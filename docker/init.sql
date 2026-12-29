-- Separate databases. The ones ending in _test are wiped by the integration tests
CREATE DATABASE IF NOT EXISTS reservation_test CHARACTER SET utf8mb4;
GRANT ALL PRIVILEGES ON reservation_test.* TO 'reservation'@'%';
CREATE DATABASE IF NOT EXISTS stages CHARACTER SET utf8mb4;
GRANT ALL PRIVILEGES ON stages.* TO 'reservation'@'%';
CREATE DATABASE IF NOT EXISTS stages_test CHARACTER SET utf8mb4;
GRANT ALL PRIVILEGES ON stages_test.* TO 'reservation'@'%';
