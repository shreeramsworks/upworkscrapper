const { connect } = require("puppeteer-real-browser");

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Parses days text to number (e.g. "Posted 2 hours ago" -> 0, "Posted 3 days ago" -> 3)
 */
function parseDaysAgo(text) {
    if (!text) return 0;
    const lowerText = text.toLowerCase();
    if (lowerText.includes('hour') || lowerText.includes('minute') || lowerText.includes('second')) return 0;
    const match = lowerText.match(/(\d+)\s+day/);
    if (match && match[1]) {
        return parseInt(match[1], 10);
    }
    return 0; // Default to 0 if we can't parse it
}

async function scrapeUpwork({ url, cookieString, keyword, days, numJobs }) {
  let browserInstance;
  try {
    const { browser, page } = await connect({
      headless: 'auto',
      turnstile: true,
      disableXvfb: false,
      ignoreAllFlags: false
    });
    browserInstance = browser;

    if (cookieString) {
        console.log("Injecting cookies...");
        // Parse raw cookie string to Puppeteer format
        // e.g., "cookie1=value1; cookie2=value2"
        const cookies = cookieString.split(';')
            .filter(pair => pair.trim() !== '')
            .map(pair => {
                const [name, ...rest] = pair.trim().split('=');
                return {
                    name: name.trim(),
                    value: rest.join('=').trim(),
                    domain: '.upwork.com',
                    path: '/'
                };
            });

        if (cookies.length > 0) {
            await page.setCookie(...cookies);
            console.log(`Injected ${cookies.length} cookies.`);
        }
    }

    console.log(`Navigating to ${url}`);

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    console.log('Page loaded, waiting for job listings (and cloudflare to pass)...');

    // Cloudflare check
    let cfCleared = false;
    for (let i = 0; i < 30; i++) {
        try {
            const hasMain = await page.$('main, section[data-test="job-tile"], .up-card-section, article');
            if (hasMain) {
                cfCleared = true;
                console.log('Cloudflare cleared, main content loaded.');
                break;
            }
        } catch (e) {
        }
        console.log('Waiting for Cloudflare...', await page.title());
        await delay(2000);
    }

    if (!cfCleared) {
        console.log('Timed out waiting for main content, possibly stuck on CF.');
    }

    // Give it a moment to load elements
    await delay(5000);

    const jobs = await page.evaluate(() => {
      const jobCards = document.querySelectorAll('article, section[data-test="job-tile"], section[data-ev-label="search_results_impression"]');
      const results = [];

      jobCards.forEach(card => {
        const titleElement = card.querySelector('h2 a, h3 a, [data-test="job-title"], .job-tile-title a, h2.job-tile-title, h2[data-test="job-tile-title"] a');
        if (!titleElement) return;

        const title = titleElement.innerText.trim();
        const link = titleElement.href || (titleElement.querySelector('a') ? titleElement.querySelector('a').href : null);

        const costElement = card.querySelector('[data-test="job-type"], strong, [data-test="is-fixed-price"]');
        const cost = costElement ? costElement.innerText.trim() : null;

        const descriptionElement = card.querySelector('[data-test="job-description-text"], .job-description, p, span[data-test="job-description-text"]');
        const description = descriptionElement ? descriptionElement.innerText.trim() : null;

        const featuresElements = card.querySelectorAll('ul li, [data-test="features"] li');
        const features = [];
        featuresElements.forEach(el => {
            const text = el.innerText.trim().replace(/\n+/g, ' ');
            if (text.length > 0) features.push(text);
        });

        const typeElement = card.querySelector('[data-test="job-type"]');
        const type = typeElement ? typeElement.innerText.trim() : null;

        const timeElement = card.querySelector('[data-test="posted-on"], span[data-test="job-pub-time"]');
        const postedOn = timeElement ? timeElement.innerText.trim() : null;

        results.push({
          title,
          link,
          cost,
          type,
          postedOn,
          features,
          description,
        });
      });

      return results;
    });

    console.log(`Scraped ${jobs.length} jobs initially.`);

    let filteredJobs = jobs;

    // Filter by Keyword
    if (keyword) {
        const lowerKeyword = keyword.toLowerCase();
        filteredJobs = filteredJobs.filter(job => {
            return (job.title && job.title.toLowerCase().includes(lowerKeyword)) ||
                   (job.description && job.description.toLowerCase().includes(lowerKeyword));
        });
    }

    // Filter by Days
    if (days !== undefined && days !== null) {
        filteredJobs = filteredJobs.filter(job => {
            const jobDaysAgo = parseDaysAgo(job.postedOn);
            return jobDaysAgo <= days;
        });
    }

    // Filter by Number of Jobs
    if (numJobs && numJobs > 0) {
        filteredJobs = filteredJobs.slice(0, numJobs);
    }

    return filteredJobs;
  } catch (error) {
    console.error('Error during scraping:', error);
    throw error;
  } finally {
    if (browserInstance) {
      await browserInstance.close();
    }
  }
}

module.exports = {
  scrapeUpwork
};
