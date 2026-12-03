import { web } from '@e2e-dev/web';
import type { E2EConfig } from 'e2e';

const webPort = process.env.E2E_WEB_PORT ?? '5190';
const apiPort = process.env.E2E_API_PORT ?? '8790';

export default {
  tests: 'e2e/**/*.e2e.ts',
  timeout: 120_000,
  targets: [
    {
      name: 'web',
      engine: web({ viewport: { width: 1440, height: 900 } }),
      app: {
        url: `http://localhost:${webPort}`,
        readyUrl: `http://localhost:${webPort}/api/v1/auth-methods`,
        command: {
          executable: 'bash',
          args: ['scripts/e2e-serve.sh'],
          env: { E2E_WEB_PORT: webPort, E2E_API_PORT: apiPort },
          startupTimeout: 120_000,
          log: '.e2e/logs/app.log',
        },
      },
    },
  ],
} satisfies E2EConfig;
