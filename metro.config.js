// Expo's default Metro config (https://docs.expo.dev/guides/customizing-metro), plus one rule:
// git worktrees of coding agents live under .claude/ (each with its own node_modules) and must
// never be crawled or bundled, or Metro takes minutes to start and finds every module twice.
// Only the .claude/ of this project root: a worktree is itself under .claude/ and must still bundle.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const existing = config.resolver.blockList;
const blockList = Array.isArray(existing) ? existing : existing ? [existing] : [];
const root = __dirname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
config.resolver.blockList = [...blockList, new RegExp(`^${root}[\\\\/]\\.claude[\\\\/].*`)];

module.exports = config;
