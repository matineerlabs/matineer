import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'Matineer - Movie Marathon Planner',
    description: 'Plan the ultimate movie day. Find showtimes, avoid overlaps, and line up the perfect back-to-back screenings.',
    permissions: ['storage', 'unlimitedStorage'],
    host_permissions: [
      'https://*.amctheatres.com/*',
      'https://*.mdblist.com/*'
    ],
    web_accessible_resources: [
      {
        resources: ['index.html', 'chunks/*', 'assets/*', 'icon/*'],
        matches: ['https://www.amctheatres.com/movie-theatres/*/*/showtimes*']
      },
      {
        resources: ['icon/32.png'],
        matches: ['https://queue.amctheatres.com/*']
      }
    ],
    action: {
      default_title: 'Open Matineer'
    }
  }
});
