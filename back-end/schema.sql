-- Run explicitly against vehicle_ai AFTER comparing with any existing tables.
-- Never drops tables or modifies existing tables. Datetimes are UTC.
CREATE TABLE IF NOT EXISTS cameras (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(120) NOT NULL,
 location VARCHAR(200) NOT NULL DEFAULT '',
 enabled BOOLEAN NOT NULL DEFAULT TRUE,
 status VARCHAR(20) NOT NULL DEFAULT 'unknown',
 rtsp_url TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS camera_tasks (
 camera_id BIGINT UNSIGNED NOT NULL,
 task_type VARCHAR(40) NOT NULL,
 enabled BOOLEAN NOT NULL DEFAULT TRUE,
 config JSON NOT NULL,
 PRIMARY KEY (camera_id, task_type),
 FOREIGN KEY (camera_id) REFERENCES cameras(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS subusers (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(120) NOT NULL UNIQUE,
 name VARCHAR(120) NOT NULL DEFAULT '',
 password_hash VARCHAR(256) NOT NULL,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vehicle_count_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 camera_id BIGINT UNSIGNED NOT NULL,
 track_id BIGINT NULL,
 direction VARCHAR(8) NULL,
 confidence DOUBLE NULL,
 vehicle_type VARCHAR(120) NOT NULL DEFAULT '',
 gender VARCHAR(40) NOT NULL DEFAULT '',
 vehicle_model VARCHAR(120) NOT NULL DEFAULT '',
 vehicle_color VARCHAR(80) NOT NULL DEFAULT '',
 plate_text VARCHAR(80) NOT NULL DEFAULT '',
 plate_province VARCHAR(120) NOT NULL DEFAULT '',
 counted_at DATETIME(6) NOT NULL,
 INDEX idx_time (counted_at),
 INDEX idx_camera_time (camera_id, counted_at),
 FOREIGN KEY (camera_id) REFERENCES cameras(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS people_detection_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 camera_id BIGINT UNSIGNED NOT NULL,
 track_id BIGINT NULL,
 direction VARCHAR(8) NULL,
 confidence DOUBLE NULL,
 vehicle_type VARCHAR(120) NOT NULL DEFAULT '',
 gender VARCHAR(40) NOT NULL DEFAULT '',
 vehicle_model VARCHAR(120) NOT NULL DEFAULT '',
 vehicle_color VARCHAR(80) NOT NULL DEFAULT '',
 plate_text VARCHAR(80) NOT NULL DEFAULT '',
 plate_province VARCHAR(120) NOT NULL DEFAULT '',
 detected_at DATETIME(6) NOT NULL,
 INDEX idx_time (detected_at),
 INDEX idx_camera_time (camera_id, detected_at),
 FOREIGN KEY (camera_id) REFERENCES cameras(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vehicle_model_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 camera_id BIGINT UNSIGNED NOT NULL,
 track_id BIGINT NULL,
 direction VARCHAR(8) NULL,
 confidence DOUBLE NULL,
 vehicle_type VARCHAR(120) NOT NULL DEFAULT '',
 gender VARCHAR(40) NOT NULL DEFAULT '',
 vehicle_model VARCHAR(120) NOT NULL DEFAULT '',
 vehicle_color VARCHAR(80) NOT NULL DEFAULT '',
 plate_text VARCHAR(80) NOT NULL DEFAULT '',
 plate_province VARCHAR(120) NOT NULL DEFAULT '',
 detected_at DATETIME(6) NOT NULL,
 INDEX idx_time (detected_at),
 INDEX idx_camera_time (camera_id, detected_at),
 FOREIGN KEY (camera_id) REFERENCES cameras(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS vehicle_color_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 camera_id BIGINT UNSIGNED NOT NULL,
 track_id BIGINT NULL,
 direction VARCHAR(8) NULL,
 confidence DOUBLE NULL,
 vehicle_type VARCHAR(120) NOT NULL DEFAULT '',
 gender VARCHAR(40) NOT NULL DEFAULT '',
 vehicle_model VARCHAR(120) NOT NULL DEFAULT '',
 vehicle_color VARCHAR(80) NOT NULL DEFAULT '',
 plate_text VARCHAR(80) NOT NULL DEFAULT '',
 plate_province VARCHAR(120) NOT NULL DEFAULT '',
 detected_at DATETIME(6) NOT NULL,
 INDEX idx_time (detected_at),
 INDEX idx_camera_time (camera_id, detected_at),
 FOREIGN KEY (camera_id) REFERENCES cameras(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS license_plate_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 camera_id BIGINT UNSIGNED NOT NULL,
 track_id BIGINT NULL,
 direction VARCHAR(8) NULL,
 confidence DOUBLE NULL,
 vehicle_type VARCHAR(120) NOT NULL DEFAULT '',
 gender VARCHAR(40) NOT NULL DEFAULT '',
 vehicle_model VARCHAR(120) NOT NULL DEFAULT '',
 vehicle_color VARCHAR(80) NOT NULL DEFAULT '',
 plate_text VARCHAR(80) NOT NULL DEFAULT '',
 plate_province VARCHAR(120) NOT NULL DEFAULT '',
 detected_at DATETIME(6) NOT NULL,
 INDEX idx_time (detected_at),
 INDEX idx_camera_time (camera_id, detected_at),
 FOREIGN KEY (camera_id) REFERENCES cameras(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
