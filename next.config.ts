import type { NextConfig } from 'next'

const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
}
export default config
