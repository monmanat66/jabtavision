"""Create the first Super Admin locally; never provide public self-registration."""
import getpass
import secrets
from pathlib import Path
import os
import auth_store

if __name__=='__main__':
    username=input('Super Admin username [superadmin]: ').strip() or 'superadmin'
    name=input('Display name [Super Admin]: ').strip() or 'Super Admin'
    password=getpass.getpass('Password (12+ chars; blank to generate a private credential file): ')
    generated=not password
    if generated: password=secrets.token_urlsafe(24)
    auth_store.bootstrap(username,name,password)
    if generated:
        target=auth_store.store_path().parent/'initial-admin.txt'
        fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w') as handle: handle.write('Username: '+username+'\nPassword: '+password+'\nChange this password at first login.\n')
        print('Initial credentials saved to '+str(target))
    else: print('Super Admin created. Change the initial password at first login.')
