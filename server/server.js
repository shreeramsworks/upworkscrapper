const express = require('express');
const { scrapeUpwork } = require('./scraper');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: '10mb' }));

app.post('/api/scrape', async (req, res) => {
    try {
        const { url, cookieString, keyword, days, numJobs } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        console.log(`Received request to scrape: ${url}`);
        console.log(`Filters - Keyword: ${keyword}, Days: ${days}, NumJobs: ${numJobs}`);

        const data = await scrapeUpwork({ url, cookieString, keyword, days, numJobs });

        res.json({
            success: true,
            count: data.length,
            data
        });
    } catch (error) {
        console.error('Error in /api/scrape:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

app.listen(port, () => {
    console.log(`Upwork Scraper Server running on port ${port}`);
});
