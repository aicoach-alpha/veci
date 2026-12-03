import { badge, escapeHtml, setBusy } from '../lib/dom.js';
import { formatBytes, formatDuration, formatMemory } from '../lib/format.js';

export default {
	id: 'system',
	title: 'System',
	eyebrow: 'DEVICE',
	icon: 'system',

	async render({ api, state, root, toast, confirm }) {
		const [board, info, health, systemLogs] = await Promise.all([
			api.board(),
			api.systemInfo(),
			api.veci('health').catch(() => ({})),
			api.veci('logs', { source: 'system', limit: 150 }).catch(() => ({ source: 'system', output: 'Logs are unavailable.' }))
		]);
		const memory = formatMemory(info.memory || {});
		const model = board.model || board.board_name || 'OpenWrt Router';
		const firmware = board.release?.description || board.release?.version || 'OpenWrt';

		root.innerHTML = `
			<div class="page-intro">
				<div><h2>System</h2><p>Hardware identity comes directly from OpenWrt. VeCI never substitutes a hardcoded router model.</p></div>
				<a class="button button-secondary" href="/cgi-bin/luci/admin/system/system">Advanced system settings</a>
			</div>

			<section class="device-profile">
				<div class="device-profile-mark">V</div>
				<div class="device-profile-main">
					<p class="eyebrow">HARDWARE</p>
					<h3>${escapeHtml(model)}</h3>
					<p>${escapeHtml(board.board_name || 'OpenWrt device')}</p>
				</div>
				<div class="device-profile-status">${badge('Running', 'success')}</div>
			</section>

			<div class="content-grid content-grid-2">
				<article class="panel">
					<div class="panel-heading"><div><p class="eyebrow">SOFTWARE</p><h3>Firmware</h3></div></div>
					<div class="detail-list">
						<div><span>OpenWrt</span><strong>${escapeHtml(firmware)}</strong></div>
						<div><span>Kernel</span><strong>${escapeHtml(board.kernel || '—')}</strong></div>
						<div><span>Architecture</span><strong>${escapeHtml(board.system || board.release?.target || '—')}</strong></div>
					</div>
				</article>
				<article class="panel">
					<div class="panel-heading"><div><p class="eyebrow">RESOURCES</p><h3>Runtime</h3></div></div>
					<div class="detail-list">
						<div><span>Uptime</span><strong>${escapeHtml(formatDuration(info.uptime || 0))}</strong></div>
						<div><span>Memory used</span><strong>${formatBytes(memory.used)} / ${formatBytes(memory.total)}</strong></div>
						<div><span>Load</span><strong>${escapeHtml((info.load || []).map(value => (Number(value) / 65535).toFixed(2)).join(' · ') || '—')}</strong></div>
						<div><span>Storage</span><strong>${escapeHtml(health.overlay || '—')}</strong></div>
					</div>
				</article>
			</div>

			<article class="panel system-log-panel">
				<div class="panel-heading">
					<div><p class="eyebrow">LOGS</p><h3>Router events</h3></div>
					<div class="log-controls">
						<button class="button button-compact button-primary" data-log-source="system" type="button">System</button>
						<button class="button button-compact button-secondary" data-log-source="kernel" type="button">Kernel</button>
						<button class="button button-compact button-secondary" id="refresh-logs" type="button">Refresh</button>
					</div>
				</div>
				<pre id="system-log-output" class="system-log-output">${escapeHtml(systemLogs.output || 'No log entries.')}</pre>
				<p class="panel-copy">VeCI loads only the newest 150 lines to keep memory usage low on small routers.</p>
			</article>

			<article class="panel danger-panel">
				<div class="panel-heading">
					<div><p class="eyebrow">POWER</p><h3>Restart router</h3></div>
					<button id="reboot-router" class="button button-danger" type="button">Reboot</button>
				</div>
				<p class="panel-copy">The router will disconnect clients temporarily while OpenWrt restarts.</p>
			</article>
		`;

		let activeSource = 'system';
		const output = root.querySelector('#system-log-output');
		const sourceButtons = [...root.querySelectorAll('[data-log-source]')];
		const refreshButton = root.querySelector('#refresh-logs');

		const loadLogs = async source => {
			activeSource = source;
			setBusy(refreshButton, true, 'Loading…');
			try {
				const result = await api.veci('logs', { source, limit: 150 });
				output.textContent = result.output || 'No log entries.';
				sourceButtons.forEach(button => {
					const selected = button.dataset.logSource === activeSource;
					button.classList.toggle('button-primary', selected);
					button.classList.toggle('button-secondary', !selected);
				});
			} catch (error) {
				toast(error.message || 'Could not load router logs.', 'error');
			} finally {
				setBusy(refreshButton, false);
			}
		};

		sourceButtons.forEach(button => button.addEventListener('click', () => loadLogs(button.dataset.logSource)));
		refreshButton.addEventListener('click', () => loadLogs(activeSource));

		const reboot = root.querySelector('#reboot-router');
		reboot.addEventListener('click', async () => {
			const allowed = await confirm({
				title: 'Reboot this router?',
				message: 'All network connections will be interrupted for a short time.',
				confirmLabel: 'Reboot router',
				tone: 'danger'
			});
			if (!allowed) return;
			setBusy(reboot, true, 'Rebooting…');
			try {
				await api.call('system', 'reboot', {});
				toast('Reboot command sent', 'success');
			} catch (error) {
				toast(error.message, 'error');
				setBusy(reboot, false);
			}
		});

		state.board = board;
		state.system = info;
	}
};
