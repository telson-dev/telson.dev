/* 后端地址配置：
   - 线上：静态站在 telson.dev（GitHub Pages），后端在 winbow-net.com（云服务器）。
     服务器上 /api/ 已被 Express 留言板老项目占用，游戏后端走独立路径 /mycity/api/，
     nginx 反代到 127.0.0.1:8787（telson-api.service）。跨域用 Bearer token（cloud.js）。
   - 本地调试（devserver 同源反代 /api）：自动用相对路径，生产形态与线上一致。 */
window.MC_API = (location.hostname === '127.0.0.1' || location.hostname === 'localhost')
  ? '/api'
  : 'https://winbow-net.com/mycity/api';
