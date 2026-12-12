import {defineConfig} from '@playwright/test'
export default defineConfig({testDir:'./e2e',reporter:[['json',{outputFile:'test-results/results.json'}]],use:{browserName:'chromium'}})
