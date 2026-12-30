// stamped once and inherited by the build workers, so every chunk agrees on it
process.env.NEXT_PUBLIC_APP_VERSION ||=
  "jiit-planner-v" +
  new Date()
    .toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" })
    .replaceAll("-", ".")
    .replaceAll(":", ".")
    .replace(" ", "_");

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION },
  redirects: async () => {
    return [
      {
        source: '/batch',
        destination: '/',
        permanent: true,
      },

    ]
  },
  headers: async () => {
    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, must-revalidate',
          },
        ],
      },
    ]
  }
}

export default nextConfig;