import { parseArgs } from "node:util";
import { OddsLink } from "./client";
import { OddsLinkError } from "./errors";
import { VERSION } from "./version";

const HELP = `oddslink ${VERSION} - command-line client for the OddsLink API (https://oddslink.app)

Usage:
  oddslink sports
  oddslink bookmakers
  oddslink markets [--sport nfl]
  oddslink events <sport>
  oddslink odds <sport> [--markets h2h,spreads] [--bookmakers pinnacle,draftkings] [--format decimal]
  oddslink props <sport> --markets player_pass_yds [--bookmakers ...] [--format decimal]
  oddslink scores <sport> [--live]
  oddslink usage

Prints JSON to stdout. Reads the API key from ODDSLINK_API_KEY.

Options:
  -h, --help     Show this help
  -v, --version  Show the version`;

const OPTIONS = {
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
  sport: { type: "string" },
  markets: { type: "string" },
  bookmakers: { type: "string" },
  format: { type: "string" },
  live: { type: "boolean" },
} as const;

class UsageError extends Error {}

export async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (e) {
    process.stderr.write(`oddslink: ${(e as Error).message}\n\n${HELP}\n`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, sport] = positionals;
  if (values.help || command === undefined || command === "help") {
    process.stdout.write(`${HELP}\n`);
    return 0;
  }
  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  try {
    const data = await run(command, sport, values);
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return 0;
  } catch (e) {
    if (e instanceof UsageError) {
      process.stderr.write(`oddslink: ${e.message}\n\n${HELP}\n`);
      return 2;
    }
    if (e instanceof OddsLinkError) {
      const parts = [e.statusCode, e.code].filter((p) => p !== undefined).join(" ");
      process.stderr.write(`oddslink: ${parts ? `${parts}: ` : ""}${e.message}\n`);
      if (e.requestId) process.stderr.write(`request id: ${e.requestId}\n`);
      return 1;
    }
    process.stderr.write(`oddslink: ${(e as Error).message}\n`);
    return 1;
  }
}

type Values = {
  sport?: string;
  markets?: string;
  bookmakers?: string;
  format?: string;
  live?: boolean;
};

async function run(command: string, sport: string | undefined, values: Values): Promise<unknown> {
  const needSport = (): string => {
    if (!sport) throw new UsageError(`'${command}' needs a sport key, e.g. oddslink ${command} nfl`);
    return sport;
  };
  const oddsFormat = (): "american" | "decimal" | undefined => {
    const f = values.format;
    if (f === undefined || f === "american" || f === "decimal") return f;
    throw new UsageError(`--format must be american or decimal, got '${f}'`);
  };

  switch (command) {
    case "sports":
      return new OddsLink().sports.list();
    case "bookmakers":
      return new OddsLink().bookmakers.list();
    case "markets":
      return new OddsLink().markets.list({ sport: values.sport });
    case "events":
      return new OddsLink().events.list(needSport());
    case "odds":
      return new OddsLink().odds.list(needSport(), {
        markets: values.markets,
        bookmakers: values.bookmakers,
        oddsFormat: oddsFormat(),
      });
    case "props": {
      const s = needSport();
      if (!values.markets) throw new UsageError("'props' needs --markets, e.g. --markets player_pass_yds");
      return new OddsLink().props.list(s, {
        markets: values.markets,
        bookmakers: values.bookmakers,
        oddsFormat: oddsFormat(),
      });
    }
    case "scores":
      return new OddsLink().scores.list(needSport(), { live: values.live || undefined });
    case "usage":
      return new OddsLink().account.usage();
    default:
      throw new UsageError(`unknown command '${command}'`);
  }
}
