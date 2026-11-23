import pytest
from fastapi import HTTPException
import auth_store as auth

@pytest.fixture(autouse=True)
def isolated(monkeypatch,tmp_path):
    monkeypatch.setenv('AUTH_DB_DRIVER','sqlite')
    monkeypatch.setenv('AUTH_DB_FILE',str(tmp_path/'auth.sqlite3'))


def test_passwords_and_session_revocation():
    uid=auth.bootstrap('Admin','Admin','temporary-pass-123')
    token,user=auth.login('ADMIN','temporary-pass-123')
    assert user['id']==uid and user['must_change_password']
    assert 'password_hash' not in user
    assert auth.session_user(token)['username']=='admin'
    with auth.store() as conn: assert conn.execute('SELECT token_hash FROM auth_sessions').fetchone()[0] != token
    auth.change_password(uid,'temporary-pass-123','new-password-456')
    with pytest.raises(HTTPException) as error: auth.session_user(token)
    assert error.value.status_code==401
    token,user=auth.login('admin','new-password-456')
    assert not user['must_change_password']
    auth.logout(token)
    with pytest.raises(HTTPException): auth.session_user(token)


def test_failed_logins_are_persisted_and_throttled():
    auth.bootstrap('admin','Admin','temporary-pass-123')
    for _ in range(5):
        with pytest.raises(HTTPException) as error: auth.login('admin','bad')
        assert error.value.status_code==401
    with pytest.raises(HTTPException) as error: auth.login('admin','temporary-pass-123')
    assert error.value.status_code==429


def test_disabled_user_cannot_use_existing_session():
    auth.bootstrap('admin','Admin','temporary-pass-123')
    token,_=auth.login('admin','temporary-pass-123')
    with auth.store() as conn: conn.execute('UPDATE auth_users SET enabled=0')
    with pytest.raises(HTTPException): auth.session_user(token)
    with pytest.raises(HTTPException): auth.bootstrap('another','Admin','temporary-pass-123')
