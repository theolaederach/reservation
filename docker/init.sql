-- Separate database, wiped by the integration tests
CREATE DATABASE reservation_test CHARACTER SET utf8mb4;
GRANT ALL PRIVILEGES ON reservation_test.* TO 'reservation'@'%';
