// Monaco 的 standalone 服务集合是「第一次用到时初始化」的：
// 之后再 registerSingleton 就不会进入集合，运行时报「UNKNOWN service」。
// 所以依赖服务的贡献必须在这里、在主包加载阶段就把服务模块引进来。
import 'monaco-editor/esm/vs/editor/contrib/codelens/browser/codeLensCache.js';
