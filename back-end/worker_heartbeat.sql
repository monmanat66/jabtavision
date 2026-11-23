CREATE TABLE IF NOT EXISTS worker_heartbeat (
  worker_id VARCHAR(64) NOT NULL PRIMARY KEY,
  instance_id VARCHAR(36) NOT NULL,
  pid INT NOT NULL,
  started_at DATETIME(6) NOT NULL,
  heartbeat_at DATETIME(6) NOT NULL,
  stopped_at DATETIME(6) NULL,
  camera_threads TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
