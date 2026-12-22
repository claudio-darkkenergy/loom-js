// The `loom` command: `build`, `dev`, `prerender` and `serve` over
// `loom.config.*`.
import { withAdapter } from './adapter';
import { build } from './build';
import type { ResolvedConfig } from './config';
import { dev } from './dev';
import { loadConfig } from './load-config';
import { prerender } from './prerender';
import { resolveConfig, resolveMode } from './resolve-config';
import { serve } from './serve';
import { parseArgs } from 'node:util';

const USAGE = `Usage: loom <build|dev|prerender|serve> [options]

Commands:
  build             Bundle, emit shells and prerender (production by default)
  dev               Watch, rebuild and serve with live reload
  prerender         Re-run the prerender phase against an existing build
  serve             Serve an existing build as a reference CDN: files, the
                    server handler (reactive responses cached until a
                    content change purges them), then the root shell

Options:
  --config <file>   Config file (default: loom.config.{ts,mts,js,mjs} in cwd)
  --mode <mode>     development | production (build defaults to production,
                    or development when NODE_ENV=development; dev is always
                    development)
  --outDir <dir>    Build directory (also LOOM_BUILD_DIR; default: build)
  --prerender       dev only: render every route on each run, so prerendered
                    pages and hydration can be tested with live reload
  -h, --help        Show this help`;

const COMMANDS = {
    build,
    dev,
    prerender: withAdapter((config: ResolvedConfig) => prerender(config)),
    serve
} as const;

type Command = keyof typeof COMMANDS;

const isCommand = (name: string): name is Command => name in COMMANDS;

export const cli = async (
    argv: string[],
    env: NodeJS.ProcessEnv = process.env
) => {
    const { positionals, values } = parseArgs({
        allowPositionals: true,
        args: argv,
        options: {
            config: { type: 'string' },
            help: { short: 'h', type: 'boolean' },
            mode: { type: 'string' },
            outDir: { type: 'string' },
            prerender: { type: 'boolean' }
        }
    });
    const [command] = positionals;

    if (values.help || !command) {
        console.info(USAGE);

        if (!command && !values.help) {
            process.exitCode = 1;
        }

        return;
    }

    if (!isCommand(command)) {
        throw new Error(`[loom] unknown command "${command}".\n\n${USAGE}`);
    }

    if (values.prerender && command !== 'dev') {
        throw new Error(
            `[loom] --prerender only applies to \`loom dev\`.\n\n${USAGE}`
        );
    }

    const cwd = process.cwd();
    const { config, file } = await loadConfig(cwd, values.config);
    const resolved = await resolveConfig(config, {
        configFile: file,
        cwd,
        mode: command === 'dev' ? 'development' : resolveMode(values.mode, env),
        outDir: values.outDir ?? env.LOOM_BUILD_DIR
    });

    await (command === 'dev'
        ? dev(resolved, { prerender: values.prerender })
        : command === 'serve'
          ? serve(resolved)
          : COMMANDS[command](resolved));
};
