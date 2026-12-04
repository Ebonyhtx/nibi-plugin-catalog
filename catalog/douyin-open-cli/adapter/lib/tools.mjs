import { statSync } from "node:fs";
import { cliErrorFromJson, readQrImage } from "./cli.mjs";

const GUIDE_URL =
  "https://lf-aihub.douyinpic.com/obj/developer/douyin-open-cli/douyin-open-cli-installation-guide.md";
const TERMS_URL =
  "https://lf3-cdn-tos.draftstatic.com/obj/ies-hotsoon-draft/microapp/86028a46-aa98-44d8-96eb-7b6add11cbe9.html";

function objectSchema(properties = {}, required = []) {
  return {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

function text(description) {
  return { type: "string", description };
}

function number(description, minimum, maximum) {
  return {
    type: "number",
    description,
    ...(minimum === undefined ? {} : { minimum }),
    ...(maximum === undefined ? {} : { maximum }),
  };
}

function boolean(description) {
  return { type: "boolean", description };
}

function jsonResult(json, options = {}) {
  const { image = null, hint = null } = options;
  const serialized = JSON.stringify(json, null, 2);
  const content = [
    {
      type: "text",
      text: serialized.length > 20000 ? `${serialized.slice(0, 20000)}\n…` : serialized,
    },
  ];
  if (hint) content.push({ type: "text", text: hint });
  if (image) {
    content.push({
      type: "image",
      data: image.buffer.toString("base64"),
      mimeType: image.mimeType,
    });
  }
  return {
    content,
    structuredContent: json && typeof json === "object" && !Array.isArray(json) ? json : undefined,
    isError: json?.ok === false,
  };
}

function authHint(data) {
  if (!data || typeof data !== "object") return null;
  if (data.logged_in === true) return "登录成功。";
  if (data.status === "pending") {
    return "请用抖音「扫一扫」扫描二维码，并在手机上确认；确认后回复我，我再检查登录结果。";
  }
  if (data.status === "expired" || data.expired === true) {
    return "二维码已过期，请重新发起登录。";
  }
  return null;
}

async function runJson(runner, args, options) {
  const result = await runner.run(args, options);
  if (!result.json) {
    throw new Error(result.raw || "douyin-open-cli returned no JSON output");
  }
  return result.json;
}

function cliFailure(json) {
  const error = cliErrorFromJson(json);
  if (!error) return null;
  return error;
}

export function createTools(input) {
  const { runner, logger = () => {} } = input;

  const status = {
    name: "status",
    description:
      "检查抖音开放 CLI 是否已准备好、CLI 版本、当前登录状态。首次使用时会自动从抖音官方源安装 CLI。",
    inputSchema: objectSchema({}),
    handler: async () => {
      let cliState = runner.state();
      if (cliState.status === "idle" || cliState.status === "resolving") {
        runner.ensure().catch(() => {});
        try {
          await runner.get(3000);
        } catch {
          // 仍在安装/失败时用下面的快照返回。
        }
        cliState = runner.state();
      }
      const data = {
        install: {
          status: cliState.status,
          cli: cliState.cli,
          error: cliState.error,
          guide_url: GUIDE_URL,
          terms_url: TERMS_URL,
        },
        platform: process.platform,
        arch: process.arch,
        auth: null,
      };
      if (cliState.status === "ready") {
        try {
          const authJson = await runJson(runner, ["auth", "status", "--output", "json"], {
            timeoutMs: 30000,
            waitMs: 5000,
          });
          data.auth = authJson.data ?? authJson;
          data.auth.error = cliFailure(authJson);
        } catch (error) {
          data.auth = {
            error: {
              code: "STATUS_FAILED",
              message: error instanceof Error ? error.message : String(error),
            },
          };
        }
      }
      return jsonResult({ ok: true, data });
    },
  };

  const install = {
    name: "install",
    description:
      "重试或强制重新安装抖音开放 CLI。普通安装会在适配器启动时自动进行；这个工具用于失败重试或强制升级。",
    inputSchema: objectSchema({
      force: boolean("为 true 时重新下载并覆盖当前插件目录内的 CLI；不修改系统 PATH。"),
    }),
    handler: async (args) => {
      const state = await runner.install({ force: args.force === true });
      return jsonResult({ ok: true, data: state });
    },
  };

  const authBegin = {
    name: "auth_begin",
    description:
      "发起抖音扫码登录，返回二维码图片、验证链接、过期时间和轮询间隔。用户扫码确认后调用 auth_complete。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "login", "--begin", "--output", "json"], {
        timeoutMs: 120000,
      });
      const data = json.data ?? {};
      const image = readQrImage(data.qr_image_path, runner.dataDir);
      return jsonResult(json, {
        image,
        hint: authHint(data),
      });
    },
  };

  const authComplete = {
    name: "auth_complete",
    description:
      "检查一次当前扫码登录是否完成。仍在 pending 时按 retry_after_seconds 等待后再调用；不要并发轮询，也不要重复 auth_begin。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "login", "--complete", "--output", "json"], {
        timeoutMs: 120000,
      });
      const data = json.data ?? {};
      const image = readQrImage(data.qr_image_path, runner.dataDir);
      return jsonResult(json, {
        image: data.status === "pending" ? image : null,
        hint: authHint(data),
      });
    },
  };

  const authLogout = {
    name: "auth_logout",
    description: "退出当前抖音登录，删除本地登录态。只在用户明确要求退出时使用。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["auth", "logout", "--output", "json"], {
        timeoutMs: 60000,
      });
      return jsonResult(json);
    },
  };

  const videoList = {
    name: "video_list",
    description: "列出当前授权用户已发布的抖音作品（只读）。",
    inputSchema: objectSchema({
      count: number("返回数量，1–30，默认 20。", 1, 30),
      max_time: number("排他上界时间戳（毫秒），默认当前时间。"),
      min_time: number("包含下界时间戳（毫秒）。"),
      type: text("媒体类型过滤，例如 video / image。"),
    }),
    handler: async (args) => {
      const cliArgs = ["video", "list", "--output", "json"];
      if (args.count !== undefined) cliArgs.push("--count", String(args.count));
      if (args.max_time !== undefined) cliArgs.push("--max-time", String(args.max_time));
      if (args.min_time !== undefined) cliArgs.push("--min-time", String(args.min_time));
      if (args.type) cliArgs.push("--type", String(args.type));
      const json = await runJson(runner, cliArgs, { timeoutMs: 120000 });
      return jsonResult(json);
    },
  };

  const videoGet = {
    name: "video_get",
    description: "按 video_id 获取一条抖音作品的详情（只读）。",
    inputSchema: objectSchema(
      {
        video_id: number("数字作品 ID。", 1),
      },
      ["video_id"],
    ),
    handler: async (args) => {
      const json = await runJson(
        runner,
        ["video", "get", "--video-id", String(args.video_id), "--output", "json"],
        { timeoutMs: 120000 },
      );
      return jsonResult(json);
    },
  };

  const search = {
    name: "search",
    description: "使用抖音 V3 搜索内容或用户（只读）。",
    inputSchema: objectSchema(
      {
        keyword: text("搜索关键词。"),
        kind: {
          type: "string",
          enum: ["all", "video", "users", "image_text"],
          description: "搜索类型，默认 all。",
        },
        count: number("每页数量；实际上限由服务端决定。", 1, 50),
        cursor: number("上一页返回的 cursor。"),
        sort_type: number("0=相关度，1=点赞，2=最新。", 0, 2),
        publish_time: {
          type: "number",
          enum: [0, 1, 7, 180],
          description: "发布时间窗口：0=不限，1=一天，7=七天，180=半年。",
        },
        duration: text("时长过滤：空=不限，0=一分钟内，1~5=1–5 分钟，5~10000=5 分钟以上。"),
        search_id: text("首页返回的 search_id，翻页时必填。"),
        filter: text("用户搜索的服务端过滤串（仅 kind=users）。"),
      },
      ["keyword"],
    ),
    handler: async (args) => {
      const kind = args.kind || "all";
      if (!["all", "video", "users", "image_text"].includes(kind)) {
        throw new Error(`unsupported search kind: ${String(kind)}`);
      }
      const subcommand = kind === "image_text" ? "image-text" : kind;
      const cliArgs = ["search", subcommand, "--keyword", String(args.keyword), "--output", "json"];
      if (args.count !== undefined) cliArgs.push("--count", String(args.count));
      if (args.cursor !== undefined) cliArgs.push("--cursor", String(args.cursor));
      if (args.sort_type !== undefined) cliArgs.push("--sort-type", String(args.sort_type));
      if (args.publish_time !== undefined) cliArgs.push("--publish-time", String(args.publish_time));
      if (args.duration) cliArgs.push("--duration", String(args.duration));
      if (args.search_id) cliArgs.push("--search-id", String(args.search_id));
      if (args.filter && kind === "users") cliArgs.push("--filter", String(args.filter));
      const json = await runJson(runner, cliArgs, { timeoutMs: 120000 });
      return jsonResult(json);
    },
  };

  const userProfile = {
    name: "user_profile",
    description: "获取当前授权用户的抖音资料（只读）。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["user", "profile", "--output", "json"], {
        timeoutMs: 120000,
      });
      return jsonResult(json);
    },
  };

  const userFollowerCount = {
    name: "user_follower_count",
    description: "获取当前授权用户的公开粉丝数（只读）。",
    inputSchema: objectSchema({}),
    handler: async () => {
      const json = await runJson(runner, ["user", "follower-count", "--output", "json"], {
        timeoutMs: 120000,
      });
      return jsonResult(json);
    },
  };

  const videoPublish = {
    name: "video_publish",
    description:
      "发布视频。默认 dry-run；只有用户明确说“确认发布”后才传 confirm=true，工具才会加 --yes。",
    inputSchema: objectSchema(
      {
        file: text("本地视频文件路径。"),
        title: text("视频标题。"),
        dry_run: boolean("默认 true；为 false 也仍要 confirm=true 才会真正发布。"),
        confirm: boolean("用户明确确认后才传 true。"),
        retries: number("上传重试次数 0–3。", 0, 3),
      },
      ["file"],
    ),
    handler: async (args) => {
      const file = String(args.file || "");
      try {
        if (!statSync(file).isFile()) throw new Error("not a file");
      } catch {
        throw new Error(`video file not found: ${file}`);
      }
      const confirmed = args.confirm === true;
      const cliArgs = ["video", "publish", "--file", file, "--output", "json"];
      if (args.title) cliArgs.push("--title", String(args.title));
      if (args.retries !== undefined) cliArgs.push("--retries", String(args.retries));
      cliArgs.push(confirmed ? "--yes" : "--dry-run");
      const json = await runJson(runner, cliArgs, { timeoutMs: 600000 });
      return jsonResult({
        ...json,
        data: {
          ...(json.data ?? {}),
          confirmed,
          dry_run: !confirmed,
        },
      });
    },
  };

  const tools = [
    status,
    install,
    authBegin,
    authComplete,
    authLogout,
    videoList,
    videoGet,
    search,
    userProfile,
    userFollowerCount,
    videoPublish,
  ];

  return tools;
}
