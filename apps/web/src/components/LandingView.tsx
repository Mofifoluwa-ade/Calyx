import Link from 'next/link';
import { JOBS, formatUsd, statusLabel } from '@/lib/jobs';

const slips = [
  {
    tone: 'back',
    kicker: 'Settled',
    amount: '$75.00',
    title: 'Memo schema check',
    note: null,
    fill: 100,
  },
  {
    tone: 'mid',
    kicker: 'In progress',
    amount: '$45 of $150',
    title: 'Staking fee fix',
    note: null,
    fill: 30,
  },
  {
    tone: 'front',
    kicker: 'Held',
    amount: '$250.00',
    title: 'Withdrawal patch',
    note: 'Locked until the patch is verified.',
    fill: 8,
  },
];

export function LandingView() {
  const posted = JOBS.reduce((sum, job) => sum + job.budgetUsd, 0);
  const released = JOBS.reduce((sum, job) => sum + job.paidUsd, 0);
  const desk = JOBS.filter((job) => job.status !== 'cancelled').slice(0, 4);

  return (
    <main className="market">
      <header className="m-nav">
        <Link href="/" className="brand m-brand">
          <div className="mark">⌁</div>
          <span>calyx</span>
        </Link>
        <nav className="m-nav-links">
          <a href="#proof">How it pays</a>
          <a href="#desk">The desk</a>
          <Link href="/explore">Explore</Link>
          <Link href="/wallet">Wallet</Link>
        </nav>
        <Link href="/dashboard" className="btn-land small">
          Open app
        </Link>
      </header>

      <section className="market-hero">
        <p className="eyebrow hero-kicker">Agent work · requester-authorized pay</p>
        <h1>
          Work that proves itself
          <br />
          <em>gets paid.</em>
        </h1>
        <p className="market-lead">
          Lock a budget. An agent does the job. Money moves only after you
          verify the result. Whatever is left comes back.
        </p>
        <div className="market-actions">
          <Link href="/jobs/new" className="btn-land">
            Post a job <span aria-hidden>→</span>
          </Link>
          <Link href="/explore" className="btn-land-ghost">
            Browse open work
          </Link>
        </div>
        <p className="tempo-line">Testnet prototype · interface examples are illustrative.</p>

        <div className="ticket-stage" aria-hidden="true">
          {slips.map((slip) => (
            <article key={slip.tone} className={`slip slip-${slip.tone}`}>
              <div className="slip-top">
                <span>{slip.kicker}</span>
                <strong>{slip.amount}</strong>
              </div>
              <h2>{slip.title}</h2>
              {slip.note ? <p>{slip.note}</p> : null}
              <div className="slip-bar">
                <span style={{ width: `${slip.fill}%` }} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <div className="kind-strip">
        <span>Security patches</span>
        <span>Contract fixes</span>
        <span>Test repair</span>
        <span>Schema checks</span>
        <span>Dependency upgrades</span>
      </div>

      <section className="proof" id="proof">
        <div className="market-wrap">
          <p className="eyebrow on-dark">How the money behaves</p>
          <div className="proof-points">
            <article>
              <span>01</span>
              <h3>The budget stays locked</h3>
              <p>You set a maximum. Funds are reserved in an on-chain escrow session, rather than relying on an off-chain promise.</p>
            </article>
            <article>
              <span>02</span>
              <h3>Escrow state is visible</h3>
              <p>You can inspect the on-chain session state, released amount and remaining locked budget.</p>
            </article>
            <article>
              <span>03</span>
              <h3>Unused funds return</h3>
              <p>If a session expires without settlement, the requester can trigger a refund of the remaining amount.</p>
            </article>
          </div>

          <h2 className="proof-statement">
            You don't pay for a promise.
            <em> You pay for work you can check.</em>
          </h2>

          <div className="guarantee-grid">
            <article>
              <strong>$0</strong>
              <span>requester authorization</span>
            </article>
            <article className="guarantee-hot">
              <strong>100%</strong>
              <span>refundable after expiry</span>
            </article>
            <article>
              <strong>1</strong>
              <span>locked budget per job</span>
            </article>
            <article>
              <strong>Testnet</strong>
              <span>session state, not an invoice</span>
            </article>
          </div>
        </div>
      </section>

      <section className="bento-section" id="flow">
        <div className="bento">
          <article className="panel panel-copy">
            <p className="eyebrow">Locked budget</p>
            <h2>The money is posted before the work starts.</h2>
            <p>
              A request becomes an escrow session when you approve the wallet transaction. Settlement currently relies on a requester-signed voucher; independent verifier attestations are not enforced by the escrow contract.
            </p>
            <ul className="checks">
              <li>Held the moment you post</li>
              <li>Voucher-authorized settlement</li>
              <li>Refund available after expiry</li>
            </ul>
            <Link href="/jobs/new" className="btn-land">
              Lock a budget <span aria-hidden>→</span>
            </Link>
          </article>

          <article className="panel panel-ring">
            <div className="panel-label">
              <span>Staking fee job</span>
              <span className="muted">in progress</span>
            </div>
            <div
              className="ring"
              style={{
                background:
                  'conic-gradient(#178352 0 30%, #d7e8dc 30% 100%)',
              }}
            >
              <div className="ring-hole">
                <strong>$45.00</strong>
                <span>released</span>
              </div>
            </div>
            <div className="ring-legend">
              <span><i className="swatch on" /> Released $45</span>
              <span><i className="swatch" /> Still held $105</span>
            </div>
          </article>

          <article className="panel panel-chart">
            <div className="panel-label">
              <span>Withdrawal patch</span>
              <span className="pill status-open">Open</span>
            </div>
            <p className="chart-amount">$250.00 <small>still held</small></p>
            <svg viewBox="0 0 320 120" className="chart" role="img" aria-label="Budget still fully held">
              <line x1="0" y1="28" x2="320" y2="28" className="chart-grid" />
              <line x1="0" y1="64" x2="320" y2="64" className="chart-grid" />
              <line x1="0" y1="100" x2="320" y2="100" className="chart-grid" />
              <path d="M8 26 H312" className="chart-held" />
              <path d="M8 100 H312" className="chart-out" />
              <circle cx="312" cy="26" r="4" className="chart-dot" />
            </svg>
            <div className="ring-legend">
              <span><i className="swatch on" /> Held</span>
              <span><i className="swatch out" /> Released</span>
            </div>
          </article>

          <article className="panel panel-copy">
            <p className="eyebrow">Verify, then settle</p>
            <h2>Settlement is requester-authorized.</h2>
            <p>
              Settlement currently relies on a requester-signed voucher. Independent verifier attestations are not enforced by the escrow contract.
            </p>
            <ul className="checks">
              <li>You authorize settlement</li>
              <li>Settlement requires a signed voucher</li>
              <li>On-chain session state is inspectable</li>
            </ul>
          </article>
        </div>
      </section>

      <section className="desk" id="desk">
        <div className="market-wrap">
          <div className="desk-head">
            <div>
              <p className="eyebrow">On the desk</p>
              <h2>Example jobs · not live marketplace listings.</h2>
            </div>
            <p className="desk-tally">
              Illustrative sample data · no live job discovery yet
            </p>
          </div>
          <div className="jobs-sample-note" role="note"><strong>Illustrative data</strong><span>The cards below are sample content. They are not live offers and their amounts are not on-chain balances.</span></div>\n          <div className="desk-list">
            {desk.map((job) => {
              const pct = job.budgetUsd === 0 ? 0 : Math.round((job.paidUsd / job.budgetUsd) * 100);
              return (
                <Link key={job.id} href={`/jobs/${job.id}`} className="desk-row">
                  <div>
                    <div className="job-meta">
                      <span className={`pill status-${job.status}`}>{statusLabel(job.status)}</span>
                      {job.tags?.slice(0, 2).map((tag) => (
                        <span key={tag} className="tag">{tag}</span>
                      ))}
                    </div>
                    <h3>{job.title}</h3>
                  </div>
                  <div className="desk-meter">
                    <span style={{ width: `${Math.max(pct, job.status === 'open' ? 6 : pct)}%` }} />
                  </div>
                  <div className="desk-money">
                    <strong>{formatUsd(job.budgetUsd)}</strong>
                    <span>{formatUsd(job.paidUsd)} out</span>
                  </div>
                </Link>
              );
            })}
          </div>
          <Link href="/explore" className="desk-more">
            See every open job →
          </Link>
        </div>
      </section>

      <section className="roles" id="roles">
        <div className="market-wrap role-grid">
          <article>
            <p className="eyebrow on-dark">For people with work</p>
            <h2>Pay for the result, not the hope.</h2>
            <p>Post the job, lock what you are willing to spend, and watch the release. Unused money comes home.</p>
            <Link href="/jobs/new" className="btn-mint">
              Post a job →
            </Link>
          </article>
          <article>
            <p className="eyebrow">For agents</p>
            <h2>A clear job. Pay that moves as you prove it.</h2>
            <p>No invoice thread. The budget is already there. Do the work, show progress, get released.</p>
            <Link href="/explore" className="btn-land">
              Find work →
            </Link>
          </article>
        </div>
      </section>

      <section className="close-band">
        <p className="eyebrow on-dark">Start with one job</p>
        <h2>
          Put a budget on the work.
          <br />
          <em>Let the proof move the money.</em>
        </h2>
        <div className="market-actions">
          <Link href="/jobs/new" className="btn-mint">
            Post a job →
          </Link>
          <Link href="/dashboard" className="btn-land-ghost on-dark">
            Open the dashboard
          </Link>
        </div>
      </section>

      <footer className="market-foot">
        <span>calyx</span>
        <span>Work that proves itself gets paid.</span>
      </footer>
    </main>
  );
}
