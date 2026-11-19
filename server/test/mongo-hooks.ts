// Runs inside every test file (jest.config.js `setupFilesAfterEnv`):
// after the file's last test, close its database connection, so Jest can
// exit without waiting on an open socket.

import { afterAll } from '@jest/globals';
import { closeFileStore } from './mongo';

afterAll(closeFileStore);
