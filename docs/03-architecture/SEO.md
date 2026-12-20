# Search Engine Optimization and Web Discoverability

## SEO scope
ZeroForm AI has two distinct surfaces:
1. **Public website:** indexable pages intended to explain the product and attract institutions.
2. **Authenticated workspace:** private operational data, never intended for search indexing.

## Public page strategy
- `/`: product name, clear value proposition, concise workflow overview and primary CTA.
- `/product`: explain scan/speak/drag workflow and deterministic validation.
- `/workflows/course-planner`
- `/workflows/student-arrangement`
- `/workflows/exam-seating`
- `/workflows/faculty-schedule`
- `/security` and `/privacy`: accurate, reviewed trust information.
- `/contact`: accessible contact route.

Each indexable page needs a unique title, meta description, one clear H1, semantic heading hierarchy, descriptive internal links, canonical URL and useful original copy. Avoid thin near-duplicate landing pages.

## Next.js implementation
- Use App Router Metadata API (`metadata` or `generateMetadata`) for titles, descriptions, canonical alternates and Open Graph metadata.
- Generate `sitemap.xml` containing canonical public URLs only.
- Configure `robots.txt` to allow public pages and disallow private workspace paths as an additional signal.
- Set `noindex, nofollow` for sign-in, workspace, imports, exports, admin and user-specific pages. Do not rely on robots.txt alone to protect confidential data.
- Add social preview images and favicon assets.
- Use server-rendered content for public pages; do not hide all meaningful content behind client-only rendering.
- Use structured data only when the page visibly supports the markup. Consider Organization and SoftwareApplication schema; do not add fabricated reviews, ratings or offers.

## Technical SEO
- HTTPS everywhere and one canonical host (redirect alternate host).
- Stable, descriptive URLs; lowercase slugs; avoid unnecessary query-parameter indexation.
- Correct 301 redirects when slugs change.
- Custom 404 and useful error pages.
- Correct language and locale metadata; add hreflang only when translated pages actually exist.
- Image alt text describes meaningful content; decorative images use empty alt.
- Avoid duplicate title/meta across workflow pages.
- Keep private API responses and user data out of public caches.
- Do not expose institution names, schedules, student names, roster data or documents in public HTML, metadata, sitemap, logs or analytics.

## Performance and Core Web Vitals
Proposed field targets at the 75th percentile:
- LCP ≤ 2.5 seconds.
- INP ≤ 200 ms.
- CLS ≤ 0.1.
Measure mobile and desktop separately using field data and lab testing. These are targets, not current results.

Implementation:
- Optimize image dimensions/formats and use responsive image delivery.
- Minimize client JavaScript on marketing pages.
- Lazy-load below-the-fold media.
- Use font subsets and avoid layout shifts.
- Cache only public immutable assets safely.
- Monitor real-user Core Web Vitals and fix regressions.

## Content SEO
Create helpful, technically accurate pages around real use cases: academic timetable planning, exam seating allocation, student project team formation and faculty workload scheduling. Explain how constraints are validated. Do not publish unsupported claims such as “100% accurate”, “zero clashes guaranteed for every institution” or “90% time saved” as factual results without measured pilot evidence.

## Measurement
Configure privacy-conscious analytics and Search Console. Track indexed pages, impressions, clicks, branded queries, demo/contact conversions, Core Web Vitals and crawl errors. Avoid tracking student-level activity on public analytics.
