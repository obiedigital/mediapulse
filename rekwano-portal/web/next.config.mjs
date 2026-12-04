/** @type {import('next').NextConfig} */
const API = process.env.API_URL || "http://localhost:8000";
export default {
  output: "standalone",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/api/:path*` }];
  },
};
