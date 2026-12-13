# Niina's Blog · 费曼阅读笔记（Chrome 插件）

主动捕捉正在阅读的网页文章与划线摘录，用费曼学习法输出总结并实时同步到博客的「分类 → 最近阅读」（`/categories/最近阅读`）模块。

## 1. 部署与密钥配置

### 线上（Cloudflare Workers）

1. 配置写入令牌（Chrome 插件与博客 `?admin=1` 管理页共用）：
   ```bash
   npx wrangler secret put READING_ADMIN_TOKEN
   ```
2. 构建并部署博客与 Worker：
   ```bash
   pnpm cf:deploy
   ```

### 本地调试

1. 在仓库根目录 `.dev.vars` 中加入一行：
   ```env
   READING_ADMIN_TOKEN=your-local-dev-token
   ```
2. 构建静态产物并启动本地 Worker：
   ```bash
   pnpm generate && pnpm cf:dev
   ```
3. 在插件「设置」中将博客地址设为 `http://127.0.0.1:8787`，填入同一令牌并点击「保存并测试连接」。

## 2. 安装 Chrome 插件（免构建）

1. 打开 Chrome 地址栏输入 `chrome://extensions/`
2. 打开右上角「开发者模式」
3. 点击「加载已解压的扩展程序」，选择本仓库的 `chrome-extension/` 目录
4. 点击插件图标 → 切到「设置」Tab → 填入博客地址（默认 `https://blog.niina.pro`）与 `READING_ADMIN_TOKEN` → 点击「保存并测试连接」

## 3. 费曼学习工作流

- **边读边划线**：在网页上选中金句 → 右键「划线加入『最近阅读』笔记」，图标角标会自动累加条数。
- **随时暂存待整理**：遇到好文章但当下没时间写总结 → 右键「快速收入『最近阅读』待整理」或在弹窗点「存待整理」（仅博主可见，不污染公开页面）。
- **费曼输出并发布**：按 `Alt+Shift+R` 或点击插件图标 → 写下「一句话用自己的话讲明白」、费曼笔记（可一键插入引导模板）、**Takeaway**（最值得带走的收获/原则）与「卡壳点 / 还没完全想通的问题」→ 选择掌握度（待重读 / 已消化 / 可复述）→ 点击「发布到博客」。
- **防丢失与去重**：输入内容按 URL 自动保存在本地草稿，误关弹窗不丢字；重读已记录的文章时会自动加载旧笔记，支持迭代深化理解。
- **数据自主权**：在插件「设置」或博客 `/categories/最近阅读?admin=1` 中可随时将单篇笔记导出为可直接放进 `content/posts/` 的博客 `.md` 草稿，或批量导出 Markdown / JSON 备份。
