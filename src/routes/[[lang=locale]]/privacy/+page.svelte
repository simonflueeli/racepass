<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalPage from '#lib/components/LegalPage.svelte';
</script>

<LegalPage title="Privacy policy" updated="[OWNER: date]">
	<p>
		This policy explains what personal data Pacecard ("we", "us") collects, why, and what you can do
		about it. Pacecard is operated by <span class="owner">[OWNER: company name]</span>,
		<span class="owner">[OWNER: postal address]</span> (the controller). Contact for privacy
		questions:
		<span class="owner">[OWNER: contact email]</span>. We keep data to the minimum the service
		needs.
	</p>

	<h2>1. What we collect</h2>
	<p>
		<b>Account.</b> Your email address and a name. With a magic link the name is derived from your email
		address; with Google sign-in we receive your name, email address and profile picture URL from Google.
		We do not store passwords.
	</p>
	<p>
		<b>Race plans.</b> The race name, date, start time and distance type; the GPX course files you upload
		(the original file and an analysed version with elevation and sections); aid stations; your training
		numbers (swim pace, bike FTP, run threshold pace, body weight, sweat rate, saltiness, riding position);
		and the plans we compute from them. A GPX file can reveal where you live if your route starts at home,
		so please check before uploading.
	</p>
	<p>
		<b>Sessions.</b> When you are signed in we store a session record with a random token, your IP address
		and your browser's user agent, for security and to keep you signed in for up to 30 days.
	</p>
	<p>
		<b>Purchases.</b> Which pass you bought (Race Pass or Season Pass), for which race, when, and the
		Stripe checkout session reference. Payment details are entered at Stripe and never reach our servers.
		Stripe may also collect a billing address to calculate VAT.
	</p>
	<p>
		<b>Cheer link.</b> If you turn on a cheer link for a race, the page is public to anyone who has the
		link. It shows your first name, the race name and date, and your planned times and aid-station spots.
		It does not show your email, weight, power numbers or course file. The page tells search engines not
		to index it. You can switch it off at any time.
	</p>
	<p>
		<b>Technical logs.</b> Cloudflare processes requests (IP address, URL, user agent) to deliver the
		site and protect it from abuse. Our error logs contain an error id, the page pattern and a scrubbed
		error message; we remove email addresses and tokens before logging.
	</p>

	<h2>2. What stays on your device</h2>
	<ul>
		<li>
			<b>Drafts.</b> While you build a plan before signing in, your draft (course and numbers) is kept
			in your browser's local storage (IndexedDB) on your device. It is sent to us only when you save
			the race or ask for a prediction. Clearing site data removes it.
		</li>
		<li>
			<b>PDFs and images.</b> Sticker sheets, plan PDFs and the lock-screen image are created in your
			browser. They are not uploaded.
		</li>
		<li>
			<b>.FIT files.</b> For the post-race review, .FIT files from your watch are read in your browser.
			We store only the derived summary (leg times, power, pace and heart-rate averages per leg and course
			section) and your optional fuel answers. The original files (up to 3 per race) are uploaded only
			if you tick "Keep the original file in my account"; they are then part of your data export and deleted
			with the review, the race or your account. With a Race Pass we email you once the day after race
			day to ask for your race file, unless you turn this off in your account or with the link in that
			email.
		</li>
		<li>
			<b>Offline copy.</b> To work at the race, the app stores its own files and your viewed plans in
			your browser cache.
		</li>
	</ul>

	<h2>3. Cookies and similar technologies</h2>
	<p>
		We use two cookies: the session cookie that keeps you signed in (HttpOnly, SameSite=Lax, Secure
		on the live site, up to 30 days), and <code>pc_currency</code>, which only remembers whether you
		chose to see prices in EUR or CHF. Both are strictly necessary for the service you request, so
		no consent banner is shown. We use the country Cloudflare derives from your IP address only to
		pick the default currency; it is not stored. We use no advertising, analytics or tracking
		cookies. Local storage in your browser (see above) is used only to make the app work.
	</p>

	<h2>4. Why we use your data (legal bases)</h2>
	<ul>
		<li>
			To provide the service you asked for: your account, plans, exports, cheer link and passes
			(contract).
		</li>
		<li>To keep the service secure, prevent abuse and fix errors (legitimate interest).</li>
		<li>To keep accounting and tax records of purchases (legal obligation).</li>
		<li>Sign-in emails and receipts are service messages. We send no marketing email.</li>
	</ul>
	<p>We do not sell your data and we do no profiling or automated decisions with legal effect.</p>

	<h2>5. Who processes your data</h2>
	<ul>
		<li>
			<b>Cloudflare, Inc.</b> Hosting, database (D1), file storage (R2) and network security.
			<span class="owner">[OWNER: confirm EU jurisdiction is set for D1 and R2]</span>
		</li>
		<li>
			<b>Stripe</b> (Stripe Payments Europe, Ltd. and affiliates). Payment processing and tax calculation.
			Stripe is an independent controller for payment data.
		</li>
		<li><b>Resend</b> sends the sign-in emails (your email address and the link).</li>
		<li>
			<b>Google</b>, only if you choose "Continue with Google".
		</li>
	</ul>
	<p>
		Some of these providers are in or may access data from the United States. Where data leaves the
		EEA, Switzerland or the UK, this relies on adequacy decisions (such as the EU-US Data Privacy
		Framework) or standard contractual clauses.
	</p>

	<h2>6. How long we keep data</h2>
	<ul>
		<li>Account, races, courses, plans and files: until you delete them or your account.</li>
		<li>Sessions: up to 30 days after last use. Magic links: 15 minutes.</li>
		<li>
			Purchase records: as long as the law requires for accounting and tax <span class="owner">
				[OWNER: confirm period, usually 10 years]
			</span>. After account deletion we keep only an anonymised record of each purchase (Stripe
			payment reference, pass type, amount, date; no name, email or race) for refunds, disputes and
			tax, next to the records held by Stripe.
		</li>
		<li>
			Database backups (Cloudflare D1 Time Travel) can contain deleted data for up to 30 days.
		</li>
		<li>Server logs: a short period set by Cloudflare.</li>
	</ul>

	<h2>7. Your rights</h2>
	<p>
		If you are in the EU/EEA, the UK or Switzerland you have the right to access, correct, delete,
		restrict and port your data, to object to processing based on legitimate interest, and to
		complain to your data protection authority (in Switzerland, the FDPIC).
	</p>
	<ul>
		<li>
			<b>Download your data.</b> Signed in, go to <a href={resolve('/account')}>Account</a> and choose
			"Download my data" for a JSON file with everything we store about you.
		</li>
		<li>
			<b>Delete your account.</b> At <a href={resolve('/account')}>Account</a> you can delete your account,
			races, courses and uploaded files immediately and permanently.
		</li>
		<li>
			Anything else: write to <span class="owner">[OWNER: contact email]</span>. We answer within
			one month.
		</li>
	</ul>

	<h2>8. Children</h2>
	<p>Pacecard is not directed at children under 16, and we do not knowingly collect their data.</p>

	<h2>9. Security</h2>
	<p>
		Traffic is encrypted with HTTPS. Access to data is limited to your signed-in account, and paid
		plans are calculated on our servers only after the purchase is verified. No system is perfectly
		secure; if a breach affects you, we will notify you and the authorities as the law requires.
	</p>

	<h2>10. Changes</h2>
	<p>
		We will update this page when our practices change and show the date at the top. For significant
		changes we will tell signed-in users by email.
	</p>
</LegalPage>
