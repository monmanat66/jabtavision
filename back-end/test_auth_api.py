from contextlib import contextmanager
import pytest
from fastapi.testclient import TestClient
import main
import auth
import auth_store as store
from test_api import client,Connection,add_camera

@pytest.fixture
def secured(client,monkeypatch,tmp_path):
    c,conn=client
    first=add_camera(c)
    second=c.post('/api/admin/cameras',json={'name':'Other','rtsp_url':'rtsp://camera/live'}).json()['camera']['id']
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car','IN',datetime('now'))",[(first,),(second,)]);conn.commit()
    monkeypatch.setenv('AUTH_DB_DRIVER','sqlite')
    monkeypatch.setenv('AUTH_DB_FILE',str(tmp_path/'auth.sqlite3'))
    monkeypatch.setenv('AUTH_ENABLED','1')
    @contextmanager
    def connect():
        yield Connection(conn)
        conn.commit()
    monkeypatch.setattr(auth,'connection',connect)
    uid=store.bootstrap('super','Super','initial-password-123')
    store.change_password(uid,'initial-password-123','personal-password-123')
    c.headers['X-Jabta-Browser']='1'
    login=c.post('/api/auth/login',json={'username':'super','password':'personal-password-123'})
    assert login.status_code==200,login.text
    c.headers['X-CSRF-Token']=login.json()['user']['csrf']
    return c,conn,first,second


def create(c,username,role,ids):
    response=c.post('/api/auth/users',json={'username':username,'name':username,'password':'initial-password-123','role':role,'camera_ids':ids})
    assert response.status_code==200,response.text
    store.change_password(response.json()['id'],'initial-password-123','personal-password-123')
    return response.json()['id']


def login(username):
    c=TestClient(main.app,headers={'X-API-Key':'test-key','X-Jabta-Browser':'1'})
    r=c.post('/api/auth/login',json={'username':username,'password':'personal-password-123'})
    assert r.status_code==200,r.text
    c.headers['X-CSRF-Token']=r.json()['user']['csrf']
    return c


def test_sessions_csrf_first_password_and_secret_routes(secured):
    c,_,first,_=secured
    anonymous=TestClient(main.app,headers={'X-API-Key':'test-key','X-Jabta-Browser':'1'})
    assert anonymous.get('/api/cameras').status_code==401
    assert 'httponly' in c.cookies.__str__().lower() or c.get('/api/auth/me').status_code==200
    assert c.post('/api/auth/logout',headers={'X-CSRF-Token':'bad'}).status_code==403
    assert c.patch('/api/auth/users/1',json={'username':'super','name':'Super','role':'user','camera_ids':[]}).status_code==409
    assert c.get('/api/auth/me').json()['user']['role_code']=='super_admin'
    response=c.post('/api/auth/users',json={'username':'newuser','name':'New','password':'initial-password-123','role':'user','camera_ids':[first]})
    assert response.status_code==200
    fresh=TestClient(main.app,headers={'X-API-Key':'test-key','X-Jabta-Browser':'1'})
    r=fresh.post('/api/auth/login',json={'username':'newuser','password':'initial-password-123'})
    assert 'HttpOnly' in r.headers['set-cookie']
    assert fresh.get('/api/cameras').status_code==403


def test_viewer_scope_applies_to_lists_totals_history_and_media(secured):
    c,_,first,second=secured
    uid=create(c,'viewer','user',[first])
    viewer=login('viewer')
    assert [cam['id'] for cam in viewer.get('/api/cameras').json()['cameras']]==[first]
    data=viewer.get('/api/summary?type=vehicle_count&range=all').json()
    assert data['total']==1
    compared=viewer.get('/api/summary?type=vehicle_count&range=all&category=cars&bucket=day&recent=0').json()
    assert compared['total']==1 and sum(row['total'] for row in compared['series'])==1
    assert viewer.get('/api/summary?type=vehicle_count&range=all&cameras=Other').json()['total']==0
    assert viewer.get('/api/auth/media?camera_id='+second).status_code==403
    assert viewer.get('/api/admin/cameras?id='+first).status_code==403
    assert viewer.get('/api/summary?recent=100000').status_code==403
    assert viewer.get('/api/auth/users').status_code==403
    assert viewer.post('/api/admin/cameras',json={'name':'Forbidden','rtsp_url':'rtsp://camera/live'}).status_code==403
    assert viewer.get('/api/occupancy').json()=={'configured':False,'restricted':True}
    assert c.patch('/api/auth/users/'+uid,json={'username':'viewer','name':'viewer','role':'user','camera_ids':[second]}).status_code==200
    assert viewer.get('/api/cameras').status_code==401


def test_master_manages_only_assigned_or_created_and_admin_cannot_edit(secured):
    c,_,first,second=secured
    create(c,'master','master_admin',[first])
    create(c,'reporter','admin',None)
    master=login('master')
    assert master.patch('/api/admin/cameras',json={'id':second,'patch':{'name':'Wrong'}}).status_code==403
    own=master.post('/api/admin/cameras',json={'name':'Own camera','rtsp_url':'rtsp://camera/live'})
    assert own.status_code==201,own.text
    own_id=own.json()['camera']['id']
    assert own_id in master.get('/api/auth/me').json()['user']['camera_ids']
    assert master.patch('/api/admin/cameras',json={'id':own_id,'patch':{'name':'Own renamed'}}).status_code==200
    reporter=login('reporter')
    assert reporter.get('/api/summary?recent=100000').status_code==200
    assert reporter.patch('/api/admin/cameras',json={'id':first,'patch':{'enabled':False}}).status_code==403
