/* 后端地址配置：
   - 线上：静态站在 telson.dev（GitHub Pages），后端在独立域名 winbow-net.com（云服务器），
     跨域走 Bearer token（cloud.js 已实现），不依赖跨站 Cookie。
   - 本地调试（devserver 同源反代 /api）：自动用相对路径，生产形态与线上一致。 */
window.MC_API = (location.hostname === '127.0.0.1' || location.hostname === 'localhost')
  ? '/api'
  : 'https://winbow-net.com/api';
