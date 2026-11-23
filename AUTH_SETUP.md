# Login and permissions

Authentication is enabled with `AUTH_ENABLED=1` in both `back-end/.env` and `font-end/.env.local`. Restart the services after changing environment configuration.

| Role | View data/live | Export | Camera/AI settings | Users and assignments | Occupancy settings |
|---|---|---|---|---|---|
| Super Admin | All cameras | Yes | All | Yes | Yes |
| Master Admin | Created/assigned cameras | Yes | Created/assigned cameras | No | No |
| Admin | All or assigned cameras | Yes | No | No | No |
| User | All or assigned cameras | No | No | No | No |

Super Admin creates accounts at `/users`, assigns roles/cameras and can disable accounts or reset passwords. New cameras created by Master Admin automatically enter that account's scope. New accounts and reset passwords require a password change on first login. Editing an account revokes its sessions. The final enabled Super Admin cannot be disabled or demoted.

Initial local credentials are in `back-end/data/initial-admin.txt` (private mode 0600). Sign in at `/login` as `superadmin` and change the generated password. For a fresh installation, run `.venv/bin/python auth_bootstrap.py` inside `back-end`; bootstrap refuses when users already exist.

Accounts, salted password hashes, session hashes, throttles and audit entries now live in MariaDB `vehicle_ai` (`auth_roles`, `auth_users`, `auth_sessions`, `auth_login_attempts`, `auth_audit`; `auth_mutex` serializes account/security changes). Back up these tables with the database. SQLite remains an explicit isolated test adapter only (`AUTH_DB_DRIVER=sqlite`), never an automatic fallback.

Runtime authentication uses the separate `jabta_auth_app` database account, restricted to this backend machine's observed source address. It has table-specific privileges, cannot modify schema or role definitions, cannot read camera tables, and can only INSERT into the audit table. Its generated secret is only in the backend private `.env` (0600). The existing camera/event database account is unchanged. Moving the backend to another machine requires provisioning the runtime grant for its new source address.

`back-end/auth_migrate.py` is a one-time local migration using the deployment database account. It creates the schema from `back-end/migrations/001_auth.sql`, makes a private consistent SQLite backup, copies roles/users/hashes/scopes/audit data transactionally, and refuses to overwrite nonempty target auth tables. Sessions are not migrated: sign in again with your current password. For a fresh MariaDB installation, apply the schema, provision the limited account, then run the bootstrap CLI. The old initial password file is not valid after the user's first password change.

Configuration: `AUTH_DB_DRIVER=mysql`, `AUTH_DB_USER`, `AUTH_DB_PASSWORD` in backend `.env`. Do not expose these variables through frontend/public environment values. DB_SSL_CA enables certificate and hostname verification for the authentication database connection. On this installation MariaDB reports TLS disabled; the destination is a confirmed Tailscale peer routed through its VPN interface. Keep this route private; enabling native database TLS requires server certificates/configuration and is not claimed as completed. Browser LAN access is currently HTTP; use HTTPS and Secure cookies before exposing login to an untrusted network.

Sessions expire after 8 hours, or 30 minutes idle. Browser requests use an HttpOnly SameSite=Lax cookie and CSRF checks for mutations. For HTTPS deployments set backend `AUTH_COOKIE_SECURE=1`. The frontend gateway keeps `DATA_API_KEY` server-side. Trusted existing integrations can still use that key directly; it grants service access and must not be given to browser users.

Camera authorization is enforced by the backend, including event totals and time extents, camera settings and media source lookups. HLS segments and snapshots also check the session/scope. Scoped accounts do not receive the shopping centre's global occupancy balance. Export permission controls the report UI and bulk requests; viewers can still read the dashboard data they are authorized to view.

Security references: [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [OWASP database least privilege](https://cheatsheetseries.owasp.org/cheatsheets/Database_Security_Cheat_Sheet.html), [Tailscale encryption](https://tailscale.com/docs/concepts/tailscale-encryption). Passwords retain unique random salts and PBKDF2-HMAC-SHA256 with 600,000 iterations; session tokens are random and stored as SHA256 hashes. This implementation is not a penetration-test certification.

Validation: default tests use temporary SQLite; opt-in `RUN_AUTH_MYSQL_TESTS=1 .venv/bin/python -m pytest test_auth_mysql.py -q` checks the real MariaDB adapter using an enclosing rollback transaction (no fixture accounts persist), including limited account permissions, password changes, session revocation and login throttling.
