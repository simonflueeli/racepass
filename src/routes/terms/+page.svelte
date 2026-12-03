<script lang="ts">
	import { resolve } from '$app/paths';
	import LegalPage from '#lib/components/LegalPage.svelte';
</script>

<LegalPage title="Terms of service" updated="[OWNER: date]">
	<p>
		These terms apply to your use of Pacecard (the "service"), operated by
		<span class="owner">[OWNER: company name]</span>,
		<span class="owner">[OWNER: postal address]</span>
		("we", "us"). Contact:
		<span class="owner">[OWNER: contact email]</span>. By creating an account or buying a pass you
		agree to these terms. How we handle personal data is described in the
		<a href={resolve('/privacy')}>privacy policy</a>.
	</p>

	<h2>1. The service</h2>
	<p>
		Pacecard turns a GPX course and your training numbers into a predicted finish time and, with a
		pass, a race plan: bike power per section, run pacing, a fuel timeline, printable stickers, a
		lock-screen image, a plan PDF and a shareable cheer link. A free prediction (finish time, range
		and leg splits) is available without payment.
	</p>

	<h2>2. Not advice; use at your own risk</h2>
	<p>
		Predictions and targets are estimates calculated from the numbers you enter and a model of
		physics and pacing. Actual results depend on weather, health, course conditions and many other
		things, and can differ a lot. Pacecard is not medical, coaching or nutrition advice. Test pacing
		and fuelling in training before using them in a race, listen to your body, and follow the race
		organiser's rules and medical staff. You are responsible for your own safety.
	</p>
	<p>
		Pacecard is an independent product. It is not affiliated with, endorsed by or sponsored by
		IRONMAN or any race organiser. Race names you type are used only to label your plan.
	</p>

	<h2>3. Your account</h2>
	<p>
		Sign in with an emailed link or Google. Keep access to your email account secure; anyone who can
		open the link can sign in as you. You must give correct information and may not use the service
		in unlawful ways, attempt to break or overload it, or scrape it automatically. You can delete
		your account at any time at <a href={resolve('/account')}>Account</a>.
	</p>

	<h2>4. Passes and prices</h2>
	<ul>
		<li>
			<b>Race Pass</b>: EUR 19 (CHF 19 for customers in Switzerland and Liechtenstein, or whenever
			you choose CHF at checkout). Unlocks the full plan, exports and cheer link for one race.
		</li>
		<li>
			<b>Season Pass</b>: EUR 49 (CHF 49). Unlocks them for any number of your races for 12 months
			from purchase.
		</li>
	</ul>
	<p>
		Prices are in euros or Swiss francs (you can choose on the pass page), one-time payments (no
		subscription, no automatic renewal) and include VAT where it applies; the amount including tax
		is shown at checkout. Payment is handled by Stripe. Features can be improved over time; we will
		not remove the core features of a pass you have already bought during its term.
	</p>

	<h2>5. Immediate delivery and withdrawal right</h2>
	<p>
		A pass is digital content delivered immediately after payment. If you are a consumer in the EU,
		you normally have a 14-day right to withdraw from a distance purchase. Before paying we ask you
		to tick a box confirming that you want immediate access and that you waive the right of
		withdrawal once the content is delivered. We store the time of your confirmation with the order.
		If you do not tick the box, you cannot buy a pass. Your statutory rights in case of defects are
		not affected.
	</p>
	<p>
		<span class="owner">
			[OWNER: decide on a goodwill refund policy, for example a refund within N days if the plan
			could not be produced for your course.]
		</span>
		If you are charged by mistake or a plan cannot be produced, contact us and we will put it right or
		refund you. A refunded pass is deactivated.
	</p>

	<h2>6. Your content</h2>
	<p>
		You keep ownership of the files and numbers you upload. You give us the right to store and
		process them to run the service for you, and, if you enable a cheer link, to show the limited
		information described in the privacy policy to people who have the link. Only upload courses you
		may use. Plans, PDFs and images we generate for you can be used for your own personal racing;
		please do not resell them.
	</p>

	<h2>7. Availability</h2>
	<p>
		We aim to keep the service available but do not promise uninterrupted operation. We may change
		or pause features, for example for maintenance. Keep a printed or saved copy of your plan for
		race day; the exports exist for this.
	</p>

	<h2>8. Liability</h2>
	<p>
		The service is provided "as is". To the extent the law allows, we are not liable for indirect or
		consequential loss, for race results or injury resulting from following a plan, or for loss
		caused by events outside our control. Our total liability to you for any claim is limited to the
		amount you paid us in the 12 months before the claim. Nothing in these terms limits liability
		that cannot be limited by law, including for intent, gross negligence, injury to life or health,
		and mandatory consumer rights.
		<span class="owner">[OWNER: lawyer to confirm wording for the jurisdictions served.]</span>
	</p>

	<h2>9. Ending the contract</h2>
	<p>
		You can stop using the service and delete your account at any time. Passes are not refunded on
		deletion except as described in section 5. We may suspend or close accounts that break these
		terms; we will tell you why, unless the law forbids it.
	</p>

	<h2>10. Changes</h2>
	<p>
		We may update these terms. For material changes we will notify signed-in users by email at least
		14 days before they apply. Changes do not apply to a pass already bought for what it includes.
	</p>

	<h2>11. Governing law and disputes</h2>
	<p>
		These terms are governed by <span class="owner">[OWNER: governing law, e.g. Swiss law]</span>
		and disputes go to the courts of <span class="owner">[OWNER: place of jurisdiction]</span>,
		without depriving consumers of the mandatory protections and courts of their country of
		residence. EU consumers can also use the European Commission's online dispute resolution
		platform.
	</p>
</LegalPage>
