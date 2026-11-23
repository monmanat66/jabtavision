"""Opaque sessions and password hashes in MariaDB; SQLite is an explicit test adapter."""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from fastapi import HTTPException

PERMISSIONS = {'dashboard.view':'ดูข้อมูลและรายงาน','live.view':'ดูภาพกล้อง','reports.export':'ส่งออกรายงาน','cameras.manage':'จัดการกล้อง','ai.manage':'ตั้งค่า AI และเส้นนับ','occupancy.manage':'ตั้งค่ายอดรถคงเหลือ','users.manage':'จัดการผู้ใช้','roles.manage':'จัดการระดับและสิทธิ์'}
ROLES = {
 'super_admin': ('Super Admin', list(PERMISSIONS)),
 'master_admin': ('Master Admin', ['dashboard.view','live.view','reports.export','cameras.manage','ai.manage']),
 'admin': ('Admin', ['dashboard.view','live.view','reports.export']),
 'user': ('User', ['dashboard.view','live.view']),
}
COOKIE = 'jabtavision_session'
SESSION_SECONDS = 8 * 3600
IDLE_SECONDS = 30 * 60


def store_path():
    return Path(os.getenv('AUTH_DB_FILE', Path(__file__).with_name('data') / 'auth.sqlite3'))


@contextmanager
def store():
    if os.getenv("AUTH_DB_DRIVER", "mysql") != "sqlite":
        from auth_mysql import store as mysql_store
        with mysql_store() as conn:
            yield conn
        return
    path = store_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=10)
    os.chmod(path, 0o600)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    try:
        conn.executescript('''
        CREATE TABLE IF NOT EXISTS auth_roles (id INTEGER PRIMARY KEY,name TEXT NOT NULL UNIQUE,code TEXT NOT NULL UNIQUE,permissions TEXT NOT NULL,protected INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS auth_users (id INTEGER PRIMARY KEY,username TEXT NOT NULL UNIQUE,name TEXT NOT NULL,password_hash TEXT NOT NULL,role_id INTEGER NOT NULL REFERENCES auth_roles(id),camera_ids TEXT,enabled INTEGER NOT NULL DEFAULT 1,must_change_password INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_sessions (token_hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,csrf TEXT NOT NULL,expires_at INTEGER NOT NULL,last_seen INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_login_attempts (account TEXT NOT NULL,at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS auth_attempt_account ON auth_login_attempts(account,at);
        CREATE TABLE IF NOT EXISTS auth_audit (id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT NOT NULL,target TEXT NOT NULL,at INTEGER NOT NULL);
        ''')
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def password_hash(password):
    if not isinstance(password,str) or not 12 <= len(password) <= 128:
        raise HTTPException(422,'รหัสผ่านต้องมีความยาว 12–128 ตัวอักษร')
    salt=secrets.token_bytes(16)
    digest=hashlib.pbkdf2_hmac('sha256',password.encode(),salt,600000)
    return 'pbkdf2_sha256$600000$'+salt.hex()+'$'+digest.hex()


def verify_password(password,encoded):
    try:
        algorithm,rounds,salt,digest=encoded.split('$')
        if algorithm!='pbkdf2_sha256' or not 100000 <= int(rounds) <= 2000000: return False
        actual=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),int(rounds))
        return hmac.compare_digest(actual,bytes.fromhex(digest))
    except (ValueError,TypeError,AttributeError): return False


def clean_username(value):
    name=value.strip().lower()
    if not re.fullmatch(r'[a-z0-9_.-]{3,64}',name):
        raise HTTPException(422,'ชื่อผู้ใช้ต้องมี 3–64 ตัว ใช้ a-z ตัวเลข จุด ขีดกลาง หรือ _')
    return name


USER_SELECT='SELECT u.*,r.name role_name,r.code role_code,r.permissions FROM auth_users u JOIN auth_roles r ON r.id=u.role_id'


def public_user(row):
    return dict(id=str(row['id']),username=row['username'],name=row['name'],role_id=str(row['role_id']),role=row['role_name'],role_code=row['role_code'],permissions=json.loads(row['permissions']),camera_ids=json.loads(row['camera_ids']) if row['camera_ids'] is not None else None,enabled=bool(row['enabled']),must_change_password=bool(row['must_change_password']))


def audit(conn,actor,action,target):
    conn.execute('INSERT INTO auth_audit(actor_id,action,target,at) VALUES(?,?,?,?)',(actor,action,str(target),int(time.time())))


def bootstrap(username,name,password):
    """Local CLI only. No unauthenticated signup route is provided."""
    username=clean_username(username)
    encoded=password_hash(password)
    with store() as conn:
        conn.execute('BEGIN IMMEDIATE')
        if conn.execute('SELECT COUNT(*) FROM auth_users').fetchone()[0]:
            raise HTTPException(409,'มีผู้ใช้เริ่มต้นแล้ว กรุณาใช้หน้าจัดการผู้ใช้')
        for code,(label,permissions) in ROLES.items():
            conn.execute('INSERT INTO auth_roles(name,code,permissions,protected) VALUES(?,?,?,1)',(label,code,json.dumps(permissions)))
        rid=conn.execute("SELECT id FROM auth_roles WHERE code='super_admin'").fetchone()[0]
        uid=conn.execute('INSERT INTO auth_users(username,name,password_hash,role_id,created_at) VALUES(?,?,?,?,?)',(username,name,encoded,rid,int(time.time()))).lastrowid
        audit(conn,uid,'bootstrap',username)
        return str(uid)


def login(username,password):
    username=username.strip().lower()[:128]
    account=hashlib.sha256(username.encode()).hexdigest()
    now=int(time.time())
    with store() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute('DELETE FROM auth_login_attempts WHERE at<?',(now-86400,))
        if conn.execute('SELECT COUNT(*) FROM auth_login_attempts WHERE account=? AND at>?',(account,now-900)).fetchone()[0]>=5:
            raise HTTPException(429,'เข้าสู่ระบบไม่สำเร็จหลายครั้ง กรุณารอ 15 นาที')
        row=conn.execute(USER_SELECT+' WHERE u.username=?',(username,)).fetchone()
        encoded=row['password_hash'] if row else 'pbkdf2_sha256$600000$'+'00'*16+'$'+'00'*32
        valid=verify_password(password,encoded)
        if not row or not row['enabled'] or not valid:
            conn.execute('INSERT INTO auth_login_attempts(account,at) VALUES(?,?)',(account,now))
            audit(conn,None,'login_failed',account)
            conn.commit()
            raise HTTPException(401,'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
        conn.execute('DELETE FROM auth_login_attempts WHERE account=?',(account,))
        conn.execute('DELETE FROM auth_sessions WHERE expires_at<=? OR last_seen<?',(now,now-IDLE_SECONDS))
        token,csrf=secrets.token_urlsafe(32),secrets.token_urlsafe(32)
        conn.execute('INSERT INTO auth_sessions VALUES(?,?,?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),row['id'],csrf,now+SESSION_SECONDS,now))
        audit(conn,row['id'],'login',username)
        return token,{**public_user(row),'csrf':csrf}


def session_user(token):
    if not token or len(token)>256: raise HTTPException(401,'กรุณาเข้าสู่ระบบ')
    digest=hashlib.sha256(token.encode()).hexdigest()
    now=int(time.time())
    with store() as conn:
        row=conn.execute(USER_SELECT+' JOIN auth_sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND s.last_seen>? AND u.enabled=1',(digest,now,now-IDLE_SECONDS)).fetchone()
        if not row: raise HTTPException(401,'กรุณาเข้าสู่ระบบใหม่')
        csrf=conn.execute('SELECT csrf FROM auth_sessions WHERE token_hash=?',(digest,)).fetchone()[0]
        conn.execute('UPDATE auth_sessions SET last_seen=? WHERE token_hash=?',(now,digest))
        return {**public_user(row),'csrf':csrf}


def logout(token):
    if token:
        with store() as conn: conn.execute('DELETE FROM auth_sessions WHERE token_hash=?',(hashlib.sha256(token.encode()).hexdigest(),))


def change_password(user_id,current,replacement):
    encoded=password_hash(replacement)
    with store() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute('SELECT password_hash FROM auth_users WHERE id=?',(user_id,)).fetchone()
        if not row or not verify_password(current,row['password_hash']): raise HTTPException(401,'รหัสผ่านปัจจุบันไม่ถูกต้อง')
        if verify_password(replacement,row['password_hash']): raise HTTPException(422,'กรุณาใช้รหัสผ่านใหม่ที่ต่างจากเดิม')
        conn.execute('UPDATE auth_users SET password_hash=?,must_change_password=0 WHERE id=?',(encoded,user_id))
        conn.execute('DELETE FROM auth_sessions WHERE user_id=?',(user_id,))
        audit(conn,user_id,'change_password',user_id)


def list_users():
    with store() as conn:
        return [public_user(row) for row in conn.execute(USER_SELECT+' ORDER BY u.id')]


def list_roles():
    with store() as conn:
        return [dict(id=str(r['id']),name=r['name'],code=r['code'],permissions=json.loads(r['permissions'])) for r in conn.execute('SELECT * FROM auth_roles ORDER BY id')]


def save_user(actor,body,user_id=None):
    username=clean_username(body.username)
    if body.role not in ROLES: raise HTTPException(422,'ระดับผู้ใช้ไม่ถูกต้อง')
    scope=None if body.role=='super_admin' else body.camera_ids
    if body.role=='master_admin' and scope is None: raise HTTPException(422,'Master Admin ต้องระบุกล้องที่ได้รับมอบหมาย')
    encoded=password_hash(body.password) if body.password else None
    with store() as conn:
        conn.execute('BEGIN IMMEDIATE')
        rid=conn.execute('SELECT id FROM auth_roles WHERE code=?',(body.role,)).fetchone()[0]
        if user_id:
            current=conn.execute(USER_SELECT+' WHERE u.id=?',(user_id,)).fetchone()
            if not current: raise HTTPException(404,'ไม่พบผู้ใช้')
            if current['role_code']=='super_admin' and (body.role!='super_admin' or not body.enabled):
                count=conn.execute("SELECT COUNT(*) FROM auth_users u JOIN auth_roles r ON r.id=u.role_id WHERE r.code='super_admin' AND u.enabled=1").fetchone()[0]
                if count<=1: raise HTTPException(409,'ต้องมี Super Admin ที่เปิดใช้งานอย่างน้อย 1 คน')
            conn.execute('UPDATE auth_users SET username=?,name=?,role_id=?,camera_ids=?,enabled=? WHERE id=?',(username,body.name,rid,json.dumps(scope) if scope is not None else None,int(body.enabled),user_id))
            if encoded: conn.execute('UPDATE auth_users SET password_hash=?,must_change_password=1 WHERE id=?',(encoded,user_id))
            conn.execute('DELETE FROM auth_sessions WHERE user_id=?',(user_id,))
        else:
            if not encoded: raise HTTPException(422,'กรุณาระบุรหัสผ่านเริ่มต้น')
            user_id=conn.execute('INSERT INTO auth_users(username,name,password_hash,role_id,camera_ids,enabled,created_at) VALUES(?,?,?,?,?,?,?)',(username,body.name,encoded,rid,json.dumps(scope) if scope is not None else None,int(body.enabled),int(time.time()))).lastrowid
        audit(conn,actor,'save_user',user_id)
        return str(user_id)


def grant_created_camera(user,camera_id):
    if not user or user['role_code']!='master_admin': return
    with store() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute('SELECT camera_ids FROM auth_users WHERE id=?',(user['id'],)).fetchone()
        ids=json.loads(row['camera_ids']) if row['camera_ids'] else []
        conn.execute('UPDATE auth_users SET camera_ids=? WHERE id=?',(json.dumps(list(dict.fromkeys([*ids,str(camera_id)]))),user['id']))
