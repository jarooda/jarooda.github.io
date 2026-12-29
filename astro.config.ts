import { defineConfig } from "astro/config"
import { loadEnv } from "vite"
import mdx from "@astrojs/mdx"
import react from "@astrojs/react"
import icon from "astro-icon"
import sitemap from "@astrojs/sitemap"
import autolinkHeadings from "rehype-autolink-headings"
import rehypeExternalLinks from "rehype-external-links"
import rehypeSlug from "rehype-slug"
import { unified } from "@astrojs/markdown-remark"
import sentry from "@sentry/astro"

import { remarkReadingTime } from "./src/utils/remark-reading-time"
import { autolinkConfig } from "./src/utils/rehype-auto-link"

import tailwindcss from "@tailwindcss/vite"

const nodeEnv = process.env.NODE_ENV || "development"
const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT } = loadEnv(
  nodeEnv,
  process.cwd(),
  ""
)

// Set by `pnpm build-local`, so local builds don't send source maps or releases to Sentry.
const skipSentryUpload = process.argv.includes("--no-sentry-upload")

// Kept out of the sitemap: noindex pages, and /classic, whose canonical is the homepage.
const SITEMAP_EXCLUDED = /^\/(classic|collections|friend-code|tags\/.+)\/?$/

// https://astro.build/config
export default defineConfig({
  // Must be the host that answers directly: jaluwibowo.id redirects to www.
  site: "https://www.jaluwibowo.id",

  // The 3D room was developed under /room before it became the homepage.
  redirects: {
    "/room": "/"
  },

  integrations: [
    icon({ iconDir: "src/assets/icons" }),
    mdx(),
    react(),
    sitemap({
      filter: (page) => !SITEMAP_EXCLUDED.test(new URL(page).pathname)
    }),
    sentry({
      org: SENTRY_ORG,
      project: SENTRY_PROJECT,
      authToken: SENTRY_AUTH_TOKEN,
      sourcemaps: { upload: !skipSentryUpload },
      release: skipSentryUpload
        ? { create: false, finalize: false, setCommits: false }
        : undefined,
      telemetry: false
    })
  ],

  markdown: {
    syntaxHighlight: "prism",
    processor: unified({
      gfm: true,
      remarkPlugins: [remarkReadingTime],
      rehypePlugins: [
        rehypeSlug,
        [autolinkHeadings, autolinkConfig],
        [
          rehypeExternalLinks,
          {
            target: "_blank",
            rel: "noreferrer"
          }
        ]
      ]
    })
  },

  vite: {
    plugins: [
      tailwindcss()
    ],
    build: {
      sourcemap: true,
      rollupOptions: {
        onwarn(warning, warn) {
          // Suppress sourcemap warnings for astro:transitions plugin
          if (warning.code === 'SOURCEMAP_ERROR' && warning.message.includes('astro:transitions')) {
            return;
          }
          warn(warning);
        }
      }
    }
  }
})
