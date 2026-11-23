import hmac
import os
import sqlite3
import pymysql
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import Field, field_validator
from models import StrictModel
from db import connection
import auth_store as store


def enabled(): return os.getenv('AUTH_ENABLED','0')=='1'


def require_permission(user,permission):
    if permission not in user['permissions']: raise HTTPException(403,'คุณไม่มีสิทธิ์ดำเนินการนี้')


def require_camera(user,camera_id):
    ids=user['camera_ids']
    if ids is not None and str(camera_id) not in ids: raise HTTPException(403,'คุณไม่มีสิทธิ์เข้าถึงกล้องนี้')


def scoped_params(request):
    params=dict(request.query_params)
    params.pop('_allowed_camera_ids',None)
    user=getattr(request.state,'auth_user',None)
    if user and user['camera_ids'] is not None: params['_allowed_camera_ids']=user['camera_ids']
    return params


def scoped_sql(request,column='id'):
    user=getattr(request.state,'auth_user',None)
    ids=user['camera_ids'] if user else None
    if ids is None: return '',[]
    if not ids: return ' WHERE 1=0',[]
    return ' WHERE '+column+' IN ('+','.join(['%s']*len(ids))+')',ids


async def guard(request,call_next):
    request.state.auth_user=None
    if not enabled() or not request.url.path.startswith('/api/'): return await call_next(request)
    path=request.url.path
    key=os.getenv('DATA_API_KEY','')
    service=bool(key and hmac.compare_digest(request.headers.get('x-api-key',''),key))
    if path=='/api/health': return await call_next(request)
    if service and request.headers.get('x-jabta-browser')!='1' and not path.startswith('/api/auth/'):
        return await call_next(request)
    try:
        if not service: raise HTTPException(401,'กรุณาเข้าสู่ระบบ')
        if path=='/api/auth/login': return await call_next(request)
        user=store.session_user(request.cookies.get(store.COOKIE))
        request.state.auth_user=user
        if user['must_change_password'] and path not in ('/api/auth/me','/api/auth/password','/api/auth/logout'):
            raise HTTPException(403,'กรุณาเปลี่ยนรหัสผ่านเริ่มต้นก่อนใช้งาน')
        if request.method not in ('GET','HEAD','OPTIONS'):
            if not hmac.compare_digest(request.headers.get('x-csrf-token',''),user['csrf']): raise HTTPException(403,'คำขอหมดอายุ กรุณาโหลดหน้าใหม่')
        permission='dashboard.view'
        if path in ('/api/notifications','/api/workers'): permission='cameras.manage'
        if path.startswith('/api/auth/users') or path=='/api/auth/roles': permission='users.manage'
        elif path.startswith('/api/auth/media'): permission='live.view'
        elif path.startswith('/api/admin/cameras'): permission='cameras.manage'
        elif path.startswith('/api/admin/tasks') or path.startswith('/api/admin/task-models'): permission='ai.manage'
        elif path.startswith('/api/admin/'): raise HTTPException(403,'กรุณาใช้หน้าจัดการผู้ใช้ใหม่')
        elif path=='/api/occupancy' and request.method!='GET': permission='occupancy.manage'
        elif path in ('/api/events','/api/detections') and request.method!='GET': raise HTTPException(403,'ไม่อนุญาตให้บันทึกเหตุการณ์ผ่านบัญชีผู้ใช้')
        elif path.startswith('/api/auth/'):
            if path not in ('/api/auth/me','/api/auth/logout','/api/auth/password'): raise HTTPException(404,'ไม่พบรายการ')
            permission=None
        if permission: require_permission(user,permission)
        if path=='/api/occupancy' and user['camera_ids'] is not None:
            if request.method=='GET': return JSONResponse({'configured':False,'restricted':True},headers={'Cache-Control':'no-store'})
            raise HTTPException(403,'ยอดรวมศูนย์ต้องใช้สิทธิ์ดูทุกกล้อง')
        if int(request.query_params.get('recent','0') or '0')>1000 or int(request.query_params.get('limit','0') or '0')>1000: require_permission(user,'reports.export')
        if path.startswith('/api/admin/task-models') and request.method=='GET':
            from task_models import authorize_assignment_camera
            require_camera(user,authorize_assignment_camera(request))
        for param in ('camera_id',):
            cid=request.query_params.get(param)
            if cid: require_camera(user,cid)
        if path=='/api/admin/cameras' and request.query_params.get('id'): require_camera(user,request.query_params['id'])
        if path.startswith('/api/admin/') and request.method in ('POST','PATCH','DELETE'):
            body=await request.json() if request.method!='DELETE' else {}
            cid=body.get('camera_id') or (body.get('id') if path=='/api/admin/cameras' else None)
            if cid: require_camera(user,cid)
            if path=='/api/admin/cameras' and request.method=='DELETE': require_camera(user,request.query_params.get('id'))
            if path=='/api/admin/cameras' and ('counting_line' in body or any(k in body.get('patch',body) for k in ('process_every','confidence','imgsz','line_x_percent','line_position_percent'))): require_permission(user,'ai.manage')
            if path.startswith('/api/admin/task-models'):
                from task_models import authorize_assignment_camera
                require_camera(user,authorize_assignment_camera(request,body))
        return await call_next(request)
    except HTTPException as e: return JSONResponse({'error':e.detail},status_code=e.status_code,headers={'Cache-Control':'no-store'})
    except ValueError: return JSONResponse({'error':'คำขอไม่ถูกต้อง'},status_code=422)
    except (sqlite3.Error,pymysql.Error,OSError): return JSONResponse({'error':'บริการบัญชีผู้ใช้ไม่พร้อมใช้งาน'},status_code=503)


class Login(StrictModel):
    username: str=Field(min_length=1,max_length=128)
    password: str=Field(min_length=1,max_length=128)

class Password(StrictModel):
    current_password: str=Field(min_length=1,max_length=128)
    password: str=Field(min_length=12,max_length=128)

class User(StrictModel):
    username: str=Field(min_length=3,max_length=64)
    name: str=Field(min_length=1,max_length=128)
    password: Optional[str]=Field(default=None,min_length=12,max_length=128)
    role: str
    enabled: bool=True
    camera_ids: Optional[List[str]]=Field(default_factory=list,max_length=200)
    @field_validator('camera_ids')
    @classmethod
    def ids(cls,value):
        if value is None: return None
        if any(not v.isdigit() or int(v)<=0 for v in value): raise ValueError('invalid camera')
        return list(dict.fromkeys(str(int(v)) for v in value))


def make_router(require_key):
    router=APIRouter(prefix='/api/auth',dependencies=[Depends(require_key)])
    @router.post('/login')
    def login(body:Login):
        token,user=store.login(body.username,body.password)
        response=JSONResponse({'user':user})
        response.set_cookie(store.COOKIE,token,max_age=store.SESSION_SECONDS,httponly=True,secure=os.getenv('AUTH_COOKIE_SECURE','0')=='1',samesite='lax',path='/')
        return response
    @router.get('/me')
    def me(request:Request): return {'user':store.session_user(request.cookies.get(store.COOKIE))}
    @router.post('/logout')
    def logout(request:Request):
        store.logout(request.cookies.get(store.COOKIE))
        response=JSONResponse({'ok':True});response.delete_cookie(store.COOKIE,path='/');return response
    @router.post('/password')
    def password(body:Password,request:Request):
        user=store.session_user(request.cookies.get(store.COOKIE))
        store.change_password(user['id'],body.current_password,body.password)
        response=JSONResponse({'ok':True});response.delete_cookie(store.COOKIE,path='/');return response
    @router.get('/users')
    def users(request:Request):
        require_permission(store.session_user(request.cookies.get(store.COOKIE)),'users.manage')
        return {'users':store.list_users()}
    @router.get('/roles')
    def roles(request:Request):
        require_permission(store.session_user(request.cookies.get(store.COOKIE)),'users.manage')
        return {'roles':store.list_roles()}
    def save(body,request,uid=None):
        actor=store.session_user(request.cookies.get(store.COOKIE));require_permission(actor,'users.manage')
        if body.camera_ids:
            with connection() as conn,conn.cursor() as cursor:
                cursor.execute('SELECT id FROM cameras WHERE id IN ('+','.join(['%s']*len(body.camera_ids))+')',tuple(body.camera_ids))
                if {str(r['id']) for r in cursor.fetchall()}!=set(body.camera_ids): raise HTTPException(422,'ไม่พบกล้องบางตัว')
        try: return {'ok':True,'id':store.save_user(actor['id'],body,uid)}
        except (sqlite3.IntegrityError,pymysql.IntegrityError): raise HTTPException(409,'ชื่อผู้ใช้นี้มีอยู่แล้ว')
    @router.post('/users')
    def create(body:User,request:Request): return save(body,request)
    @router.patch('/users/{uid}')
    def update(uid:int,body:User,request:Request): return save(body,request,uid)
    @router.get('/media')
    def source(camera_id:str,request:Request):
        user=store.session_user(request.cookies.get(store.COOKIE));require_permission(user,'live.view');require_camera(user,camera_id)
        with connection() as conn,conn.cursor() as cursor:
            cursor.execute('SELECT rtsp_url FROM cameras WHERE id=%s AND enabled=1',(camera_id,));row=cursor.fetchone()
            if not row: raise HTTPException(404,'ไม่พบกล้องที่เปิดใช้งาน')
            return {'rtsp_url':row['rtsp_url']}
    return router
