"""Opt-in MariaDB contract test; all fixture writes are rolled back."""
import os
import secrets
from contextlib import contextmanager
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
import pymysql
import auth_mysql
import auth_store as auth

pytestmark = pytest.mark.skipif(os.getenv('RUN_AUTH_MYSQL_TESTS') != '1', reason='explicit live database test only')


def test_mysql_contract_and_limited_privileges(monkeypatch):
    raw=auth_mysql.connect()
    class Transaction:
        def cursor(self): return raw.cursor()
        def begin(self): pass  # Keep all operations in the enclosing rollback transaction.
        def commit(self): pass
        def rollback(self): pass
    @contextmanager
    def isolated(): yield auth_mysql.Connection(Transaction())
    monkeypatch.setattr(auth,'store',isolated)
    try:
        raw.begin()
        username='test_'+secrets.token_hex(12)
        password=secrets.token_urlsafe(24)
        body=SimpleNamespace(username=username,name='Rollback fixture',role='master_admin',camera_ids=[],password=password,enabled=True)
        uid=auth.save_user(None,body)
        token,user=auth.login(username,password)
        assert user['must_change_password'] and user['camera_ids']==[]
        assert 'password_hash' not in user and auth.session_user(token)['id']==uid
        auth.grant_created_camera(user,'1')
        assert auth.session_user(token)['camera_ids']==['1']
        auth.change_password(uid,password,password+'new')
        with pytest.raises(HTTPException): auth.session_user(token)
        token,user=auth.login(username,password+'new')
        assert not user['must_change_password']
        auth.logout(token)
        with pytest.raises(HTTPException): auth.session_user(token)
        for _ in range(5):
            with pytest.raises(HTTPException) as error: auth.login(username,'wrong')
            assert error.value.status_code==401
        with pytest.raises(HTTPException) as error: auth.login(username,password+'new')
        assert error.value.status_code==429
        with raw.cursor() as q:
            q.execute('SHOW GRANTS')
            grants=' '.join(str(r) for r in q.fetchall()).upper()
            assert 'CREATE' not in grants and 'ALL PRIVILEGES' not in grants
            # The application cannot read/alter the audit trail or camera secrets.
            for query in ('SELECT * FROM auth_audit LIMIT 0','SELECT rtsp_url FROM cameras LIMIT 0'):
                with pytest.raises(pymysql.Error): q.execute(query)
    finally:
        raw.rollback()
        raw.close()
