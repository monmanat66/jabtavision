-- Dedicated authentication tables; existing camera and event tables are untouched.
CREATE TABLE IF NOT EXISTS auth_roles (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
 name VARCHAR(128) NOT NULL UNIQUE,
 code VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 permissions LONGTEXT NOT NULL CHECK (JSON_VALID(permissions)),
 protected BOOLEAN NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS auth_users (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
 username VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 name VARCHAR(128) NOT NULL,
 password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 role_id BIGINT UNSIGNED NOT NULL,
 camera_ids LONGTEXT NULL CHECK (camera_ids IS NULL OR JSON_VALID(camera_ids)),
 enabled BOOLEAN NOT NULL DEFAULT 1,
 must_change_password BOOLEAN NOT NULL DEFAULT 1,
 created_at BIGINT NOT NULL,
 CONSTRAINT auth_user_role FOREIGN KEY (role_id) REFERENCES auth_roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS auth_sessions (
 token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 csrf VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 expires_at BIGINT NOT NULL,
 last_seen BIGINT NOT NULL,
 INDEX auth_session_expiry(expires_at),
 INDEX auth_session_idle(last_seen),
 CONSTRAINT auth_session_user FOREIGN KEY (user_id) REFERENCES auth_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS auth_login_attempts (
 account CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 at BIGINT NOT NULL,
 INDEX auth_attempt_account(account,at),
 INDEX auth_attempt_expiry(at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS auth_audit (
 id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
 actor_id BIGINT UNSIGNED NULL,
 action VARCHAR(64) CHARACTER SET ascii NOT NULL,
 target VARCHAR(128) NOT NULL,
 at BIGINT NOT NULL,
 INDEX auth_audit_time(at),
 INDEX auth_audit_actor(actor_id,at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS auth_mutex (id TINYINT PRIMARY KEY) ENGINE=InnoDB;
INSERT IGNORE INTO auth_mutex(id) VALUES(1);
