import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Whitepaper',
  description:
    'Follow one Calyx payment from escrow to payout. See what Nym protects on BNB Smart Chain Testnet and how Calyx Shield works.',
  alternates: { canonical: '/whitepaper' },
  openGraph: { type: 'article', url: '/whitepaper', title: 'Calyx whitepaper', images: ['/og-image.png'] },
};

const sources = 'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/';
const reference = '/whitepaper/technical';

function Plate({ shield = false }: { shield?: boolean }) {
  return (
    <figure className={`wp-plate ${shield ? 'wp-shield' : 'wp-nym'}`}>
      <div>
        <small>{shield ? 'Calyx Shield · Local prototype' : 'Nym · BNB Smart Chain Testnet'}</small>
        <h3>
          {shield ? (
            <>
              A payment
              <br />
              <em>inside the pool.</em>
            </>
          ) : (
            <>
              Public chain.
              <br />
              <em>Private route.</em>
            </>
          )}
        </h3>
      </div>
      <svg viewBox="0 0 360 300" aria-hidden="true">
        {shield ? (
          <g stroke="#154839" strokeWidth="2">
            {[-18, -6, 6].map((angle, i) => (
              <g key={angle} transform={`rotate(${angle} 170 200) translate(0 ${i * 19 - 24})`}>
                <rect
                  x="68"
                  y="80"
                  width="226"
                  height="142"
                  rx="9"
                  fill={['#134334', '#82cea0', '#fff9e7'][i]}
                />
                <path d="M70 219 L182 132 292 219 M70 83 L182 173 292 83" fill="#f6ebcb" />
                <circle cx="182" cy="157" r="23" fill="#15583c" />
                <path
                  fill="#bef4cb"
                  stroke="none"
                  d="M182 173q-15-2-17-21 10 2 17 21-9-17 0-30 9 13 0 30 7-19 17-21-2 19-17 21"
                />
              </g>
            ))}
          </g>
        ) : (
          <g fill="none" strokeWidth="1.4">
            {Array.from({ length: 27 }, (_, i) => (
              <path
                key={i}
                stroke={i % 3 ? '#b3efc3' : '#ecc981'}
                d={`M18 ${75 + i * 6} C110 ${-60 + i * 14} 210 ${390 - i * 16} 345 ${65 + i * 6}`}
              />
            ))}
          </g>
        )}
      </svg>
    </figure>
  );
}

export default function WhitepaperPage() {
  return (
    <main>
      <div className="wp-intro" id="top">
        <small>Whitepaper &nbsp; / &nbsp; v0.11 &nbsp; / &nbsp; 31 Dec 2026</small>
        <h1>
          Private payments for
          <br />
          <em>autonomous work.</em>
        </h1>
        <p>
          An agent earns three payments in three fresh wallets. Then it sends them all to one treasury. Anyone
          watching can connect the jobs. How much of that trail does a payment really need to leave?
        </p>
      </div>
      <div className="wp-cover" aria-hidden="true" />
      <nav aria-label="Whitepaper contents">
        <a href="#example">01 &nbsp; Escrow</a>
        <a href="#privacy">02 &nbsp; Nym</a>
        <a href="#architecture">03 &nbsp; Shield</a>
        <a href="#limits">04 &nbsp; Limits</a>
        <Link href={reference}>
          Technical reference <ArrowUpRight size={15} />
        </Link>
      </nav>
      <article id="why">
        <section id="example">
          <small>01 &nbsp; / &nbsp; Public escrow</small>
          <h2>Follow the money.</h2>
          <p>
            Before an agent starts work, the requester sets aside a budget in a smart contract. As work
            progresses, the requester signs vouchers. Each voucher gives the total earned so far, so the agent
            can settle with the latest one.
          </p>
          <p>
            In one recorded run on BNB Smart Chain Testnet, the requester deposited{' '}
            <strong>10 test USDC</strong>. The final voucher authorized 6. Here’s where every cent went.
          </p>
          <figure className="wp-receipt">
            <figcaption>
              <small>Settlement receipt</small>
              <small>Test USDC</small>
            </figcaption>
            <div aria-hidden="true" />
            <dl>
              <dt>Worker payout</dt>
              <dd>5.91</dd>
              <dt>Protocol fee</dt>
              <dd>0.09</dd>
              <dt>Refund to requester</dt>
              <dd>4.00</dd>
              <dt>Left in escrow</dt>
              <dd>0.00</dd>
            </dl>
          </figure>
          <p id="formal">
            The contract checks the signature and the budget. It can tell how much the requester authorized.
            Whether the work met the brief is a decision the requester makes before signing.
          </p>
          <a id="evidence" href={`${sources}BSC_E2E_EVIDENCE.md`}>
            See the four testnet transactions ↗
          </a>
        </section>
        <section id="privacy">
          <small>02 &nbsp; / &nbsp; Network privacy</small>
          <h2>Who made the request?</h2>
          <p>
            A blockchain records the wallet that submitted a payment. The server that relays it can also learn
            the operator’s IP address. Those are two different ways to identify someone.
          </p>
          <Plate />
          <p>
            On BNB Smart Chain Testnet, the Calyx agent worker sends blockchain and API requests through the
            Nym mixnet by default. The destination sees a Nym exit address. The entry gateway sees the
            operator’s IP, but cannot see the final destination.
          </p>
          <p id="observer">
            All <strong>13 RPC calls</strong> in the example went through one tunnel. If setup fails, the
            worker stops. Browser wallets make their own connections, and anyone can still read the settlement
            on-chain.
          </p>
          <a href={`${sources}ROUTING_REPORT.md`}>Read the routing report ↗</a>
        </section>
        <section id="architecture">
          <small>03 &nbsp; / &nbsp; Calyx Shield</small>
          <h2>What links two jobs?</h2>
          <p>
            Reusing a wallet makes the connection obvious. Even a fresh wallet can give it away if the same
            address always sends it gas.
          </p>
          <p id="built">
            On <strong>Tempo, Robinhood, Giwa and Elysium</strong>, Shield lets a worker sign with a fresh
            address for each session. A relayer can pay the gas. The public escrow still shows the amount and
            the settlement.
          </p>
          <p>
            Shield uses a separate network design called Oblivious HTTP. One service sees who connected and
            another reads the request. Independent hosting is pending. Without that configuration, the app
            makes direct blockchain requests.
          </p>
          <Plate shield />
          <h2>Spending a private note.</h2>
          <p>
            In the local v4 prototype, a wallet keeps the details of each payment in a secret note. The pool
            records a fingerprint of that note. To spend it, the wallet proves it controls an eligible note in
            the pool without pointing to the exact deposit.
          </p>
          <p>
            The proof also produces a one-time identifier called a <em>nullifier</em>. If the same note is
            spent twice, the identifier repeats and the contract rejects the second payment. The recipient
            gets an encrypted note for the next spend.
          </p>
          <p id="surfaces">
            We tested two kinds of Calyx Passes locally. A recipient can redeem a <strong>Gift</strong>{' '}
            directly. A <strong>Work Payment</strong> needs the requester’s release. Once released, the payout
            stays reserved for the worker even after expiry.
          </p>
          <Link href={`${reference}#privacy`}>Explore the proof design and migration rules ↗</Link>
        </section>
        <section id="limits">
          <small>04 &nbsp; / &nbsp; Limits and next steps</small>
          <h2>What remains visible?</h2>
          <p>
            Return to those three wallets. Even with a pool, three withdrawals to one treasury just minutes
            after three matching deposits can tell a familiar story. Public amounts, timing and a small number
            of other users all narrow the possibilities.
          </p>
          <p id="trust">
            <strong>Calyx is testnet only.</strong> Tokens have no value. Public escrow runs on five testnets.
            The four deployed Shield pools have no registered spending verifier, and administrators can change
            key settings immediately. New Shield funding and Pass acceptance remain paused.
          </p>
          <p>
            Local proofs cannot spend older public notes. Keep an encrypted backup of existing Pass records
            and store the passphrase separately. The project cannot replace a lost note.
          </p>
          <p id="roadmap">
            Before we open shielded payments to the public, we need independent contributions to the proof
            setup, screening and recovery procedures, a migration path, new deployments and an external audit.
            Private escrow is still a prototype. Work Proofs, which let a worker show a minimum payout
            without the exact amount, run in local tests only.
          </p>
        </section>
        <footer>
          <h2>Read further.</h2>
          <Link href={reference}>
            Technical reference <ArrowUpRight />
          </Link>
          <a href={`${sources}WHITEPAPER.md`}>
            Full paper in Markdown <ArrowUpRight />
          </a>
          <a href={`${sources}THREAT_MODEL.md`}>
            Threat model <ArrowUpRight />
          </a>
          <a href="#top">Back to the top ↑</a>
        </footer>
      </article>
    </main>
  );
}
