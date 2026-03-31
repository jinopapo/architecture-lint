import fs from "node:fs";
import path from "node:path";
import { generateEslintConfigFromMermaid } from "./generator.js";

function printHelp() {
  process.stdout.write(`architecture-lint

Usage:
  architecture-lint <input.mmd> [--output <file>] [--format flat|legacy] [--boundaries-version 5|6] [--base-dir <dir>]

Options:
  --output, -o            Write generated config to a file instead of stdout
  --format                Output format: flat (default) or legacy
  --boundaries-version    eslint-plugin-boundaries major version: 5 (default) or 6
  --base-dir              Prefix capture patterns with a base directory such as "src"
  --help, -h              Show this help
`);
}

function parseArgs(argv) {
  const args = {
    format: "flat",
    boundariesVersion: "5"
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (token === "--help" || token === "-h") {
      args.help = true;
      continue;
    }

    if (token === "--output" || token === "-o") {
      args.output = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "--format") {
      args.format = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "--base-dir") {
      args.baseDir = argv[index + 1];
      index += 1;
      continue;
    }

    if (token === "--boundaries-version") {
      args.boundariesVersion = argv[index + 1];
      index += 1;
      continue;
    }

    if (!args.input) {
      args.input = token;
      continue;
    }

    throw new Error(`Unknown argument: ${token}`);
  }

  return args;
}

export function run(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);

  if (args.help || !args.input) {
    printHelp();
    return 0;
  }

  if (!["flat", "legacy"].includes(args.format)) {
    throw new Error(`Unsupported format: ${args.format}`);
  }

  if (!["5", "6"].includes(args.boundariesVersion)) {
    throw new Error(`Unsupported boundaries version: ${args.boundariesVersion}`);
  }

  const inputPath = path.resolve(args.input);
  const source = fs.readFileSync(inputPath, "utf8");
  const output = generateEslintConfigFromMermaid(source, {
    format: args.format,
    baseDir: args.baseDir,
    boundariesVersion: args.boundariesVersion
  });

  if (args.output) {
    fs.writeFileSync(path.resolve(args.output), output);
  } else {
    process.stdout.write(output);
  }

  return 0;
}
