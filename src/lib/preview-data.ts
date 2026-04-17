import type {
	BackupEntry,
	ConfigFileResponse,
	SrsEntry
} from '$lib/backend';
import { formatJson } from '$lib/json-ui';

export type PreviewBackupSnapshot = {
	entry: BackupEntry;
	config: ConfigFileResponse;
};

export const PREVIEW_CONNECTION = {
	host: 'preview',
	secret: ''
};

const buildConfigResponse = (
	json: Record<string, unknown>,
	path = '/preview/config.json'
): ConfigFileResponse => {
	const raw = formatJson(json);

	return {
		path,
		raw,
		json,
		parse_error: null
	};
};

const previewBaseConfig = {
	log: {
		level: 'info'
	},
	dns: {
		reverse_mapping: true,
		servers: [
			{
				type: 'https',
				tag: 'dns-sb',
				server: '185.222.222.222',
				server_port: 443,
				path: '/dns-query',
				tls: {
					enabled: true,
					server_name: 'dns.sb'
				}
			}
		]
	},
	inbounds: [
		{
			type: 'tun',
			tag: 'tun-in',
			interface_name: 'singtun0',
			address: ['172.19.0.1/30'],
			auto_route: true,
			auto_redirect: true,
			strict_route: true,
			stack: 'system'
		}
	],
	outbounds: [
		{
			type: 'direct',
			tag: 'direct'
		},
		{
			type: 'block',
			tag: 'block'
		},
		{
			type: 'vless',
			tag: 'vless-out',
			server: '203.0.113.20',
			server_port: 443,
			uuid: '11111111-1111-4111-8111-111111111111',
			tls: {
				enabled: true,
				server_name: 'queuev4.vk.com'
			}
		}
	],
	route: {
		auto_detect_interface: true,
		default_domain_resolver: 'dns-sb',
		final: 'vless-out',
		rule_set: [
			{
				type: 'local',
				format: 'binary',
				tag: 'antizapret',
				path: '/etc/sing-box/srs/antizapret.srs'
			},
			{
				type: 'local',
				format: 'binary',
				tag: 'runetfreedom-geosite-youtube',
				path: '/etc/sing-box/srs/youtube.srs'
			},
			{
				type: 'local',
				format: 'binary',
				tag: 'karing-geo-geosite-ads',
				path: '/etc/sing-box/srs/ads.srs'
			}
		],
		rules: [
			{
				action: 'sniff',
				sniffer: ['tls', 'http', 'quic'],
				timeout: '1s'
			},
			{
				rule_set: 'antizapret',
				action: 'route',
				outbound: 'direct'
			},
			{
				source_ip_cidr: ['192.168.31.50/32'],
				action: 'route',
				outbound: 'direct'
			},
			{
				rule_set: 'runetfreedom-geosite-youtube',
				action: 'route',
				outbound: 'vless-out'
			},
			{
				rule_set: 'karing-geo-geosite-ads',
				action: 'route',
				outbound: 'block'
			},
			{
				ip_cidr: ['8.8.8.8/32'],
				domain_suffix: ['example.com'],
				action: 'route',
				outbound: 'direct'
			},
			{
				domain_suffix: ['tab.mk'],
				action: 'route',
				outbound: 'vless-out'
			},
			{
				network: 'udp',
				outbound: 'vless-out'
			}
		]
	}
} satisfies Record<string, unknown>;

const previewCurrentConfig = buildConfigResponse(structuredClone(previewBaseConfig));

const previewDirectConfig = buildConfigResponse(
	{
		...structuredClone(previewBaseConfig),
		route: {
			...structuredClone(previewBaseConfig.route),
			final: 'direct',
			rules: structuredClone(previewBaseConfig.route.rules).filter(
				(rule) => !(typeof rule === 'object' && rule !== null && 'network' in rule && rule.network === 'udp')
			)
		}
	},
	'/preview/backups/direct-mode.json'
);

const previewMinimalConfig = buildConfigResponse(
	{
		...structuredClone(previewBaseConfig),
		route: {
			auto_detect_interface: true,
			default_domain_resolver: 'dns-sb',
			final: 'direct',
			rule_set: [],
			rules: [
				{
					ip_cidr: ['127.0.0.0/8', '192.168.0.0/16'],
					action: 'route',
					outbound: 'direct'
				}
			]
		}
	},
	'/preview/backups/minimal.json'
);

export const getPreviewDashboardState = () => {
	const backups: PreviewBackupSnapshot[] = [
		{
			entry: {
				name: 'preview-direct-mode.json',
				path: '/preview/backups/preview-direct-mode.json',
				size_bytes: previewDirectConfig.raw.length,
				modified_at: '2026-04-17T09:30:00.000Z'
			},
			config: previewDirectConfig
		},
		{
			entry: {
				name: 'preview-minimal.json',
				path: '/preview/backups/preview-minimal.json',
				size_bytes: previewMinimalConfig.raw.length,
				modified_at: '2026-04-16T18:15:00.000Z'
			},
			config: previewMinimalConfig
		}
	];

	const srsFiles: SrsEntry[] = [
		{
			name: 'antizapret.srs',
			path: '/etc/sing-box/srs/antizapret.srs',
			size_bytes: 182304,
			modified_at: '2026-04-17T08:20:00.000Z'
		},
		{
			name: 'youtube.srs',
			path: '/etc/sing-box/srs/youtube.srs',
			size_bytes: 48120,
			modified_at: '2026-04-17T08:20:00.000Z'
		},
		{
			name: 'ads.srs',
			path: '/etc/sing-box/srs/ads.srs',
			size_bytes: 12992,
			modified_at: '2026-04-17T08:20:00.000Z'
		}
	];

	return {
		config: buildConfigResponse(structuredClone(previewCurrentConfig.json as Record<string, unknown>)),
		backups,
		srsFiles
	};
};

export const PREVIEW_RUNETFREEDOM_GEOIP = [
	{ key: 'geoip:telegram', kind: 'geoip', name: 'telegram', fileName: 'telegram.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geoip/telegram.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geoip/telegram.srs' },
	{ key: 'geoip:discord', kind: 'geoip', name: 'discord', fileName: 'discord.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geoip/discord.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geoip/discord.srs' },
	{ key: 'geoip:youtube', kind: 'geoip', name: 'youtube', fileName: 'youtube.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geoip/youtube.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geoip/youtube.srs' }
] as const;

export const PREVIEW_RUNETFREEDOM_GEOSITE = [
	{ key: 'geosite:youtube', kind: 'geosite', name: 'youtube', fileName: 'youtube.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geosite/youtube.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geosite/youtube.srs' },
	{ key: 'geosite:instagram', kind: 'geosite', name: 'instagram', fileName: 'instagram.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geosite/instagram.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geosite/instagram.srs' },
	{ key: 'geosite:facebook', kind: 'geosite', name: 'facebook', fileName: 'facebook.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/russia/runetfreedom/sing-box/rule-set-geosite/facebook.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/russia/runetfreedom/sing-box/rule-set-geosite/facebook.srs' }
] as const;

export const PREVIEW_KARING_GEO_GEOIP = [
	{ key: 'geoip:telegram', kind: 'geoip', name: 'telegram', fileName: 'telegram.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geoip/telegram.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geoip/telegram.srs' },
	{ key: 'geoip:google', kind: 'geoip', name: 'google', fileName: 'google.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geoip/google.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geoip/google.srs' },
	{ key: 'geoip:cloudflare', kind: 'geoip', name: 'cloudflare', fileName: 'cloudflare.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geoip/cloudflare.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geoip/cloudflare.srs' }
] as const;

export const PREVIEW_KARING_GEO_GEOSITE = [
	{ key: 'geosite:ads', kind: 'geosite', name: 'ads', fileName: 'ads.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geosite/ads.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geosite/ads.srs' },
	{ key: 'geosite:ozon', kind: 'geosite', name: 'ozon', fileName: 'ozon.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geosite/ozon.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geosite/ozon.srs' },
	{ key: 'geosite:steam', kind: 'geosite', name: 'steam', fileName: 'steam.srs', sourceUrl: 'https://github.com/KaringX/karing-ruleset/blob/sing/geo/geosite/steam.srs', downloadUrl: 'https://raw.githubusercontent.com/KaringX/karing-ruleset/sing/geo/geosite/steam.srs' }
] as const;
