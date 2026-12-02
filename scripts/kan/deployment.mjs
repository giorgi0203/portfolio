import { appendFileSync } from 'node:fs';

const { GITHUB_REPOSITORY: repository, GH_TOKEN: token } = process.env;
const api = 'https://api.github.com/repos/' + repository;
async function github(path, body) {
  const response = await fetch(api + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(path + ' returned ' + response.status);
  return response.json();
}
function validSha(s) { return typeof s === 'string' && /^[a-f0-9]{40}$/.test(s); }
const mode = process.argv[2];
const num = process.env.PR_NUMBER;
if (mode === 'resolve') {
  if (!/^[1-9][0-9]{0,8}$/.test(num)) throw new Error('Invalid PR number');
  const pr = await github('/pulls/' + num);
  if (pr.state !== 'open' || pr.head.repo.full_name !== repository || !validSha(pr.head.sha)) throw new Error('Select an open pull request in this repository');
  appendFileSync(process.env.GITHUB_OUTPUT, 'sha=' + pr.head.sha + '\n');
} else if (mode === 'production' || mode === 'preview') {
  const sha = process.env.DEPLOYED_SHA;
  if (!validSha(sha)) throw new Error('Expected the deployed source commit');
  const production = mode === 'production';
  if (!production && !/^[1-9][0-9]{0,8}$/.test(num)) throw new Error('Invalid PR number');
  const environment = production ? 'learning-lab-production' : 'learning-lab-preview-pr-' + num;
  const target = production ? 'https://angular-compiler.giorgi.app/' : 'https://pr-' + num + '.preview.giorgi.app/';
  const prs = [];
  if (production) {
    // Record PRs GitHub confirms are ancestors of the checksum-pinned release.
    for (let page = 1; ; page++) {
      const closed = await github('/pulls?state=closed&base=main&per_page=100&page=' + page);
      for (const pr of closed.filter(p => p.merged_at && /\bKAN-\d+\b/i.test(p.title + ' ' + p.head.ref + ' ' + (p.body || '')))) {
        const comparison = await github('/compare/' + pr.merge_commit_sha + '...' + sha);
        if (['identical', 'ahead'].includes(comparison.status)) prs.push(pr.number);
      }
      if (closed.length < 100) break;
    }
  } else prs.push(Number(num));
  const deployment = await github('/deployments', {
    ref: sha, environment, auto_merge: false, required_contexts: [], production_environment: production,
    transient_environment: !production, payload: { source_sha: sha, pull_requests: prs },
    description: production ? 'Verified Learning Lab release' : 'Learning Lab PR preview',
  });
  await github('/deployments/' + deployment.id + '/statuses', {
    state: 'success', environment_url: target, log_url: 'https://github.com/' + repository + '/actions/runs/' + process.env.GITHUB_RUN_ID,
    description: 'HTTPS smoke check passed',
  });
} else throw new Error('Unexpected deployment operation');
