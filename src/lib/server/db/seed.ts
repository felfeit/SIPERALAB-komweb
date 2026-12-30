import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import type {
	EquipmentAccessoryItem,
	EquipmentSpecItem,
	InspectionChecklistItem,
	NewAuditLog,
	NewEquipment,
	NewHandoverInspection,
	NewLabHoliday,
	NewLoanRequest
} from './schema';

/**
 * Load local .env file automatically when running outside SvelteKit (e.g. `npm run db:seed`).
 */
if (!process.env.DATABASE_URL && typeof process.loadEnvFile === 'function') {
	try {
		process.loadEnvFile('.env');
	} catch {
		// Ignore missing .env when DATABASE_URL is injected via shell environment
	}
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
	throw new Error('DATABASE_URL is not set. Check your .env file or shell environment.');
}

/**
 * Demo PIC credentials for 1-click portfolio login on `/pic/login`.
 */
export const DEMO_PIC_EMAIL = 'demo.pic@informatika.kampus.ac.id';
export const DEMO_PIC_PASSWORD = 'DemoPic#2026';

function sha256(value: string): string {
	return createHash('sha256').update(value).digest('hex');
}

/**
 * Build a Date anchored to Asia/Jakarta (+07:00) offset by `dayOffset` days from today.
 */
function wibDateOffset(dayOffset: number, hour: number, minute = 0): Date {
	const now = new Date();
	const wibNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
	const baseUtc = Date.UTC(
		wibNow.getUTCFullYear(),
		wibNow.getUTCMonth(),
		wibNow.getUTCDate() + dayOffset,
		hour - 7,
		minute,
		0,
		0
	);
	return new Date(baseUtc);
}

async function seed(): Promise<void> {
	const client = postgres(DATABASE_URL!, { max: 1 });
	const db = drizzle(client, { schema });

	try {
		console.log('Seeding SIPERALAB PostgreSQL 18 database...');

		// ------------------------------------------------------------------------
		// 1. PIC Users (2 accounts, including 1 Demo PIC for 1-click login)
		// ------------------------------------------------------------------------
		const demoPasswordHash = await bcrypt.hash(DEMO_PIC_PASSWORD, 10);
		const secondaryPasswordHash = await bcrypt.hash('LabPic#2026', 10);

		const [demoPic] = await db
			.insert(schema.picUsers)
			.values({
				name: 'Rian Hidayat, S.Kom.',
				nip: '199204152019031008',
				email: DEMO_PIC_EMAIL,
				passwordHash: demoPasswordHash,
				labName: 'Lab Rekayasa Perangkat Lunak',
				phone: '6281234567801',
				role: 'SUPER_ADMIN',
				isDemoAccount: true,
				isActive: true
			})
			.onConflictDoUpdate({
				target: schema.picUsers.email,
				set: {
					name: 'Rian Hidayat, S.Kom.',
					labName: 'Lab Rekayasa Perangkat Lunak',
					phone: '6281234567801',
					role: 'SUPER_ADMIN',
					isDemoAccount: true,
					isActive: true,
					updatedAt: new Date()
				}
			})
			.returning();

		const [secondPic] = await db
			.insert(schema.picUsers)
			.values({
				name: 'Nadia Kusuma, M.T.',
				nip: '198908222017012004',
				email: 'nadia.kusuma@informatika.kampus.ac.id',
				passwordHash: secondaryPasswordHash,
				labName: 'Lab Multimedia & Grafika',
				phone: '6281234567802',
				role: 'LAB_PIC',
				isDemoAccount: false,
				isActive: true
			})
			.onConflictDoUpdate({
				target: schema.picUsers.email,
				set: {
					name: 'Nadia Kusuma, M.T.',
					labName: 'Lab Multimedia & Grafika',
					phone: '6281234567802',
					role: 'LAB_PIC',
					isDemoAccount: false,
					isActive: true,
					updatedAt: new Date()
				}
			})
			.returning();

		console.log(`Seeded 2 PIC users (Demo PIC: ${DEMO_PIC_EMAIL} / ${DEMO_PIC_PASSWORD})`);

		// ------------------------------------------------------------------------
		// 2. Laboratory Equipment (12 items across all 6 categories)
		// ------------------------------------------------------------------------
		const equipmentSeedData: Array<
			Omit<NewEquipment, 'id' | 'createdAt' | 'updatedAt'> & {
				specs: EquipmentSpecItem[];
				accessories: EquipmentAccessoryItem[];
			}
		> = [
			// Category 1: COMPUTING_LAPTOP (Komputasi & Laptop)
			{
				slug: 'lenovo-thinkpad-e14-gen-4',
				sku: 'IF-LAB-042',
				name: 'Lenovo ThinkPad E14 Gen 4',
				description:
					'Laptop praktikum berkinerja tinggi dengan prosesor Intel Core i5-1235U, RAM 16GB DDR4, dan SSD 512GB NVMe untuk pengembangan perangkat lunak dan komputasi data.',
				category: 'COMPUTING_LAPTOP',
				totalStock: 10,
				maintenanceStock: 0,
				conditionStatus: 'EXCELLENT',
				conditionNote: 'Baik • Siap Pakai',
				specs: [
					{ label: 'Prosesor', value: 'Intel Core i5-1235U (10 Core)' },
					{ label: 'Memori RAM', value: '16GB DDR4 3200MHz' },
					{ label: 'Penyimpanan', value: '512GB M.2 NVMe SSD' },
					{ label: 'Layar', value: '14 inci FHD (1920x1080) IPS Anti-Glare' },
					{ label: 'Sistem Operasi', value: 'Ubuntu 24.04 LTS & Windows 11 Pro Dual-Boot' }
				],
				accessories: [
					{ name: 'Adaptor Charger USB-C 65W', quantity: 1, required: true },
					{ name: 'Tas Sleeve Pelindung 14 inci', quantity: 1, required: true },
					{ name: 'Mouse Optik USB', quantity: 1, required: false },
					{ name: 'Kartu Garansi & Stiker Aset Lab', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Lemari A1 (Lab RPL)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'apple-macbook-air-m3',
				sku: 'IF-LAB-048',
				name: 'MacBook Air M3 13-inch',
				description:
					'Laptop ringan berbasis Apple Silicon M3 dengan RAM 16GB Unified Memory untuk praktikum pengembangan aplikasi iOS, Xcode, dan desain antarmuka.',
				category: 'COMPUTING_LAPTOP',
				totalStock: 5,
				maintenanceStock: 0,
				conditionStatus: 'EXCELLENT',
				conditionNote: 'Sangat Baik • Siap Pakai',
				specs: [
					{ label: 'Chipset', value: 'Apple M3 (8-Core CPU, 10-Core GPU)' },
					{ label: 'Memori', value: '16GB Unified Memory' },
					{ label: 'Penyimpanan', value: '512GB SSD' },
					{ label: 'Layar', value: '13.6 inci Liquid Retina True Tone' }
				],
				accessories: [
					{ name: 'Charger MagSafe 3 + Adaptor 35W', quantity: 1, required: true },
					{ name: 'USB-C Multiport Hub (HDMI + USB-A)', quantity: 1, required: true },
					{ name: 'Hardcase Sleeve 13 inci', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Lemari A2 (Lab RPL)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},

			// Category 2: CAMERA_MULTIMEDIA (Kamera & Multimedia)
			{
				slug: 'sony-alpha-a6400',
				sku: 'IF-MM-019',
				name: 'Sony Alpha A6400 Mirrorless',
				description:
					'Kamera mirrorless APS-C 24.2MP dengan lensa kit 16-50mm OSS dan perekaman video 4K UHD untuk dokumentasi proyek, riset visi komputer, dan produksi multimedia.',
				category: 'CAMERA_MULTIMEDIA',
				totalStock: 4,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • Terkalibrasi',
				specs: [
					{ label: 'Sensor', value: '24.2MP APS-C Exmor CMOS' },
					{ label: 'Lensa Kit', value: 'Sony E PZ 16-50mm f/3.5-5.6 OSS' },
					{ label: 'Resolusi Video', value: '4K UHD 30fps / Full HD 120fps' },
					{ label: 'Autofokus', value: '425-Point Fast Hybrid AF + Real-Time Eye AF' }
				],
				accessories: [
					{ name: 'Baterai NP-FW50 (Terisi Penuh)', quantity: 2, required: true },
					{ name: 'Kartu Memori SDXC 64GB UHS-I V30', quantity: 1, required: true },
					{ name: 'Charger Baterai & Kabel Micro-USB', quantity: 1, required: true },
					{ name: 'Tas Kamera Padded & Strap Leher', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 3, Dry Cabinet B1 (Lab Multimedia)',
				picId: secondPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'gopro-hero-12-black',
				sku: 'IF-MM-024',
				name: 'GoPro HERO12 Black Action Cam',
				description:
					'Kamera aksi tahan air dengan stabilisasi HyperSmooth 6.0 dan perekaman 5.3K untuk pengujian robotika lapangan dan dokumentasi uji coba pengguna.',
				category: 'CAMERA_MULTIMEDIA',
				totalStock: 4,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • Lengkap Mounting',
				specs: [
					{ label: 'Resolusi Video', value: '5.3K 60fps / 4K 120fps HDR' },
					{ label: 'Stabilisasi', value: 'HyperSmooth 6.0 + Horizon Lock' },
					{ label: 'Ketahanan Air', value: 'Hingga 10 meter tanpa housing' }
				],
				accessories: [
					{ name: 'Baterai Enduro GoPro', quantity: 2, required: true },
					{ name: 'MicroSD 128GB Extreme Pro', quantity: 1, required: true },
					{ name: 'Kabel USB-C & Mini Tripod Grip', quantity: 1, required: true },
					{ name: 'Kotak Penyimpanan Hardcase', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 3, Dry Cabinet B2 (Lab Multimedia)',
				picId: secondPic.id,
				imageUrl: null,
				isActive: true
			},

			// Category 3: AUDIO_VISUAL (Audio & Visual)
			{
				slug: 'epson-eb-x06-projector',
				sku: 'IF-AV-011',
				name: 'Projector Epson EB-X06',
				description:
					'Proyektor 3LCD 3600 Lumens beresolusi XGA (1024x768) dengan input HDMI dan VGA untuk presentasi seminar, demo tugas akhir, dan workshop kelas.',
				category: 'AUDIO_VISUAL',
				totalStock: 6,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • + Kabel HDMI',
				specs: [
					{ label: 'Kecerahan', value: '3600 Lumens Color & White Brightness' },
					{ label: 'Teknologi Proyeksi', value: '3LCD RGB Liquid Crystal Shutter' },
					{ label: 'Resolusi Native', value: 'XGA 1024 x 768 (4:3)' },
					{ label: 'Konektivitas', value: 'HDMI, VGA (D-Sub 15-pin), USB Type-A/B' }
				],
				accessories: [
					{ name: 'Kabel Power AC 2 Meter', quantity: 1, required: true },
					{ name: 'Kabel HDMI 3 Meter', quantity: 1, required: true },
					{ name: 'Remote Control + Baterai AA', quantity: 1, required: true },
					{ name: 'Tas Proyektor Epson', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Rak AV-01 (Ruang Lab Terpadu)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'audio-technica-at2020',
				sku: 'IF-AV-024',
				name: 'Microphone Audio-Technica AT2020',
				description:
					'Mikrofon kondensor kardioid studio dengan respons frekuensi 20Hz-20kHz untuk perekaman suara jernih, podcast edukasi, dan narasi video demo aplikasi.',
				category: 'AUDIO_VISUAL',
				totalStock: 4,
				maintenanceStock: 1,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • + Kabel XLR',
				specs: [
					{ label: 'Tipe Transduser', value: 'Fixed-charge Back Plate Condenser' },
					{ label: 'Pola Polar', value: 'Cardioid' },
					{ label: 'Respons Frekuensi', value: '20 Hz – 20.000 Hz' },
					{ label: 'Konektor', value: 'XLR 3-Pin (Membutuhkan Phantom Power 48V)' }
				],
				accessories: [
					{ name: 'Kabel XLR Male-to-Female 3 Meter', quantity: 1, required: true },
					{ name: 'Shockmount & Stand Meja Lipat', quantity: 1, required: true },
					{ name: 'Pop Filter Dual-Layer', quantity: 1, required: true },
					{ name: 'Pouch Pelindung Audio-Technica', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 3, Rak Audio C1 (Lab Multimedia)',
				picId: secondPic.id,
				imageUrl: null,
				isActive: true
			},

			// Category 4: NETWORKING_IOT (Jaringan & IoT)
			{
				slug: 'esp32-microcontroller-kit',
				sku: 'IF-IOT-008',
				name: 'ESP32 Microcontroller Kit + Sensor',
				description:
					'Paket praktikum IoT lengkap berisi board ESP32 DevKit V1 Wi-Fi/BLE, sensor suhu DHT22, ultrasonik HC-SR04, breadboard 830 titik, dan kabel jumper.',
				category: 'NETWORKING_IOT',
				totalStock: 15,
				maintenanceStock: 0,
				conditionStatus: 'EXCELLENT',
				conditionNote: 'Lengkap • 12 Modul',
				specs: [
					{ label: 'Mikrokontroler', value: 'ESP32-WROOM-32 Dual-Core 240MHz' },
					{ label: 'Konektivitas', value: 'Wi-Fi 802.11 b/g/n & Bluetooth 4.2 BLE' },
					{ label: 'Sensor Termasuk', value: 'DHT22, HC-SR04, PIR HC-SR501, OLED 0.96"' },
					{ label: 'Antarmuka', value: 'Micro-USB (CP2102 USB-to-UART)' }
				],
				accessories: [
					{ name: 'Board ESP32 DevKit V1', quantity: 1, required: true },
					{ name: 'Breadboard 830 Tie-Points', quantity: 1, required: true },
					{ name: 'Set Kabel Jumper Male-Male & Male-Female', quantity: 1, required: true },
					{ name: 'Kabel Data Micro-USB & Kotak Komponen', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Rak IoT-02 (Lab Jaringan & IoT)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'raspberry-pi-5-8gb-kit',
				sku: 'IF-IOT-014',
				name: 'Raspberry Pi 5 8GB Starter Kit',
				description:
					'Komputer papan tunggal Raspberry Pi 5 RAM 8GB dengan Active Cooler dan adaptor resmi 27W untuk praktikum edge computing, server lokal, dan sistem tertanam.',
				category: 'NETWORKING_IOT',
				totalStock: 8,
				maintenanceStock: 0,
				conditionStatus: 'EXCELLENT',
				conditionNote: 'Sangat Baik • + Active Cooler',
				specs: [
					{ label: 'Prosesor', value: 'Broadcom BCM2712 Quad-Core Cortex-A76 2.4GHz' },
					{ label: 'Memori RAM', value: '8GB LPDDR4X-4267' },
					{ label: 'Output Video', value: 'Dual 4Kp60 Micro-HDMI' },
					{ label: 'Jaringan', value: 'Gigabit Ethernet, Wi-Fi 5, Bluetooth 5.0' }
				],
				accessories: [
					{ name: 'Adaptor USB-C PD 27W Resmi', quantity: 1, required: true },
					{ name: 'MicroSD 64GB dengan Raspberry Pi OS', quantity: 1, required: true },
					{ name: 'Kabel Micro-HDMI ke HDMI', quantity: 1, required: true },
					{ name: 'Casing & Active Cooler Terpasang', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Rak IoT-03 (Lab Jaringan & IoT)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},

			// Category 5: STUDIO_ACCESSORIES (Aksesori Studio)
			{
				slug: 'manfrotto-compact-action-tripod',
				sku: 'IF-ST-005',
				name: 'Tripod Manfrotto Compact Action',
				description:
					'Tripod aluminium kokoh dengan tinggi maksimal 155 cm, kapasitas beban hingga 1.5 kg, dan kepala joystick ergonomis dengan quick-release plate.',
				category: 'STUDIO_ACCESSORIES',
				totalStock: 8,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • Lengkap Tas',
				specs: [
					{ label: 'Tinggi Maksimal', value: '155 cm (Terlipat 45.3 cm)' },
					{ label: 'Beban Maksimal', value: '1.5 kg' },
					{ label: 'Tipe Head', value: 'Ergonomic Joystick Photo/Movie Head' },
					{ label: 'Material', value: 'Aluminium Alloy (Berat 1.16 kg)' }
				],
				accessories: [
					{ name: 'Quick-Release Plate Bulat Manfrotto', quantity: 1, required: true },
					{ name: 'Tas Pembawa Tripod Original', quantity: 1, required: true },
					{ name: 'Adapter Mount Smartphone 1/4 inci', quantity: 1, required: false }
				],
				storageLocation: 'Gedung Informatika Lt. 3, Rak Studio D1 (Lab Multimedia)',
				picId: secondPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'godox-sl60w-led-studio-light',
				sku: 'IF-ST-012',
				name: 'Godox SL60W LED Video Light',
				description:
					'Lampu studio LED kontinyu 60W daylight 5600K dengan Bowens mount, softbox oktagonal, dan light stand 2 meter untuk pencahayaan produksi video lab.',
				category: 'STUDIO_ACCESSORIES',
				totalStock: 4,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • + Softbox 60cm',
				specs: [
					{ label: 'Daya Output', value: '60W LED Continuous' },
					{ label: 'Temperatur Warna', value: '5600K ± 200K (Daylight)' },
					{ label: 'CRI / TLCI', value: 'CRI ≥ 95 / R9 ≥ 90' },
					{ label: 'Mounting', value: 'Standard Bowens Mount' }
				],
				accessories: [
					{ name: 'Reflektor Standar & Softbox 60cm', quantity: 1, required: true },
					{ name: 'Light Stand Aluminium 200cm', quantity: 1, required: true },
					{ name: 'Kabel Power AC & Tutup Pelindung LED', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 3, Rak Studio D2 (Lab Multimedia)',
				picId: secondPic.id,
				imageUrl: null,
				isActive: true
			},

			// Category 6: MEASUREMENT_TOOLS (Alat Ukur)
			{
				slug: 'rigol-ds1054z-oscilloscope',
				sku: 'IF-MT-003',
				name: 'Digital Oscilloscope Rigol DS1054Z',
				description:
					'Osiloskop digital 4 kanal 50MHz dengan laju cuplik 1 GSa/s untuk analisis sinyal PWM, komunikasi serial SPI/I2C/UART, dan pengujian rangkaian elektronika.',
				category: 'MEASUREMENT_TOOLS',
				totalStock: 3,
				maintenanceStock: 0,
				conditionStatus: 'EXCELLENT',
				conditionNote: 'Sangat Baik • Terkalibrasi',
				specs: [
					{ label: 'Bandwidth', value: '50 MHz (4 Analog Channels)' },
					{ label: 'Sampling Rate', value: '1 GSa/s Real-Time' },
					{ label: 'Memory Depth', value: '24 Mpts' },
					{ label: 'Layar', value: '7 inci WVGA (800x480) TFT LCD' }
				],
				accessories: [
					{ name: 'Probe Pasif PVP2150 150MHz (1x/10x)', quantity: 4, required: true },
					{ name: 'Kabel Power AC Grounded', quantity: 1, required: true },
					{ name: 'Kabel USB-B untuk Capture PC', quantity: 1, required: false }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Lemari Instrumen E1 (Lab Hardware)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			},
			{
				slug: 'fluke-117-digital-multimeter',
				sku: 'IF-MT-009',
				name: 'Digital Multimeter Fluke 117',
				description:
					'Multimeter digital True-RMS dengan deteksi tegangan non-kontak VoltAlert untuk pengukuran tegangan AC/DC, arus, resistansi, dan kontinuitas rangkaian.',
				category: 'MEASUREMENT_TOOLS',
				totalStock: 6,
				maintenanceStock: 0,
				conditionStatus: 'GOOD',
				conditionNote: 'Baik • Siap Pakai',
				specs: [
					{ label: 'Tipe Pengukuran', value: 'True-RMS AC/DC Voltage & Current' },
					{ label: 'Rentang Tegangan', value: 'Hingga 600V CAT III' },
					{ label: 'Fitur Tambahan', value: 'VoltAlert Non-Contact Voltage & LoZ Mode' },
					{ label: 'Daya', value: 'Baterai 9V Alkaline' }
				],
				accessories: [
					{ name: 'Set Kabel Probe Uji TL75 (Merah & Hitam)', quantity: 1, required: true },
					{ name: 'Sarung Pelindung Karet Kuning', quantity: 1, required: true },
					{ name: 'Tas Kain Fluke', quantity: 1, required: true }
				],
				storageLocation: 'Gedung Informatika Lt. 2, Lemari Instrumen E2 (Lab Hardware)',
				picId: demoPic.id,
				imageUrl: null,
				isActive: true
			}
		];

		const equipmentBySlug = new Map<string, schema.Equipment>();

		for (const item of equipmentSeedData) {
			const [saved] = await db
				.insert(schema.equipment)
				.values(item)
				.onConflictDoUpdate({
					target: schema.equipment.slug,
					set: {
						sku: item.sku,
						name: item.name,
						description: item.description,
						category: item.category,
						totalStock: item.totalStock,
						maintenanceStock: item.maintenanceStock,
						conditionStatus: item.conditionStatus,
						conditionNote: item.conditionNote,
						specs: item.specs,
						accessories: item.accessories,
						storageLocation: item.storageLocation,
						picId: item.picId,
						isActive: item.isActive,
						updatedAt: new Date()
					}
				})
				.returning();
			equipmentBySlug.set(saved.slug, saved);
		}

		console.log(`Seeded ${equipmentBySlug.size} equipment items across 6 categories`);

		// ------------------------------------------------------------------------
		// 3. Lab & National Holidays (`lab_holidays`)
		// ------------------------------------------------------------------------
		const holidaySeedData: Array<Omit<NewLabHoliday, 'id' | 'createdAt'>> = [
			{ holidayDate: '2027-01-01', name: 'Tahun Baru 2027 Masehi', createdBy: demoPic.id },
			{
				holidayDate: '2027-01-05',
				name: 'Isra Mikraj Nabi Muhammad SAW',
				createdBy: demoPic.id
			},
			{ holidayDate: '2027-02-06', name: 'Tahun Baru Imlek 2578 Kongzili', createdBy: demoPic.id },
			{
				holidayDate: '2027-03-09',
				name: 'Hari Suci Nyepi Tahun Baru Saka 1949',
				createdBy: demoPic.id
			},
			{
				holidayDate: '2027-03-10',
				name: 'Hari Raya Idul Fitri 1448 H (Hari 1)',
				createdBy: demoPic.id
			},
			{
				holidayDate: '2027-03-11',
				name: 'Hari Raya Idul Fitri 1448 H (Hari 2)',
				createdBy: demoPic.id
			},
			{ holidayDate: '2027-03-26', name: 'Wafat Yesus Kristus', createdBy: demoPic.id },
			{ holidayDate: '2027-05-01', name: 'Hari Buruh Internasional', createdBy: demoPic.id },
			{ holidayDate: '2027-05-06', name: 'Kenaikan Yesus Kristus', createdBy: demoPic.id },
			{ holidayDate: '2027-06-01', name: 'Hari Lahir Pancasila', createdBy: demoPic.id },
			{
				holidayDate: '2027-08-17',
				name: 'Hari Kemerdekaan Republik Indonesia',
				createdBy: demoPic.id
			}
		];

		for (const holiday of holidaySeedData) {
			await db
				.insert(schema.labHolidays)
				.values(holiday)
				.onConflictDoUpdate({
					target: schema.labHolidays.holidayDate,
					set: {
						name: holiday.name,
						createdBy: holiday.createdBy
					}
				});
		}

		console.log(`Seeded ${holidaySeedData.length} upcoming national/lab holidays`);

		// ------------------------------------------------------------------------
		// 4. Sample Loan Requests (5 requests across 5 statuses)
		// ------------------------------------------------------------------------
		const thinkpad = equipmentBySlug.get('lenovo-thinkpad-e14-gen-4')!;
		const epson = equipmentBySlug.get('epson-eb-x06-projector')!;
		const sony = equipmentBySlug.get('sony-alpha-a6400')!;
		const mic = equipmentBySlug.get('audio-technica-at2020')!;
		const esp32 = equipmentBySlug.get('esp32-microcontroller-kit')!;

		const loanSeedData: Array<Omit<NewLoanRequest, 'id' | 'createdAt' | 'updatedAt'>> = [
			// 1. PENDING_APPROVAL
			{
				requestCode: 'REQ-2026-0412',
				borrowerRole: 'STUDENT',
				borrowerName: 'Andi Pratama',
				borrowerIdNumber: '23051204021',
				borrowerEmail: 'andi.pratama@student.kampus.ac.id',
				borrowerWhatsapp: '6281298765401',
				equipmentId: thinkpad.id,
				quantity: 2,
				purpose: 'Praktikum Pemrograman Web Lanjut & pengujian kontainer Docker di kelas TI-3A.',
				pickupAt: wibDateOffset(2, 9, 0),
				plannedReturnAt: wibDateOffset(4, 16, 0),
				effectiveDueAt: wibDateOffset(4, 16, 0),
				status: 'PENDING_APPROVAL',
				verificationTokenHash: sha256('seed-verify-REQ-2026-0412'),
				qrTokenHash: null,
				rejectionReason: null,
				approvedBy: null,
				verifiedAt: wibDateOffset(0, 8, 30),
				approvedAt: null,
				checkedOutAt: null,
				returnedAt: null,
				cancelledAt: null
			},
			// 2. APPROVED (ready for QR pickup)
			{
				requestCode: 'REQ-2026-0413',
				borrowerRole: 'LECTURER',
				borrowerName: 'Siti Nurhaliza, M.Kom.',
				borrowerIdNumber: '198804122015042001',
				borrowerEmail: 'siti.nurhaliza@informatika.kampus.ac.id',
				borrowerWhatsapp: '6281298765402',
				equipmentId: epson.id,
				quantity: 1,
				purpose: 'Presentasi kuliah tamu Arsitektur Sistem Terdistribusi di Ruang Seminar B.',
				pickupAt: wibDateOffset(1, 8, 30),
				plannedReturnAt: wibDateOffset(2, 16, 0),
				effectiveDueAt: wibDateOffset(2, 16, 0),
				status: 'APPROVED',
				verificationTokenHash: sha256('seed-verify-REQ-2026-0413'),
				qrTokenHash: sha256('seed-qr-REQ-2026-0413'),
				rejectionReason: null,
				approvedBy: demoPic.id,
				verifiedAt: wibDateOffset(-1, 10, 15),
				approvedAt: wibDateOffset(-1, 11, 0),
				checkedOutAt: null,
				returnedAt: null,
				cancelledAt: null
			},
			// 3. BORROWED (active loan, due today/tomorrow)
			{
				requestCode: 'REQ-2026-0409',
				borrowerRole: 'STUDENT',
				borrowerName: 'Dwi Saputra',
				borrowerIdNumber: '22051204088',
				borrowerEmail: 'dwi.saputra@student.kampus.ac.id',
				borrowerWhatsapp: '6281298765403',
				equipmentId: sony.id,
				quantity: 1,
				purpose: 'Pengambilan dataset citra wajah untuk penelitian Tugas Akhir Visi Komputer.',
				pickupAt: wibDateOffset(-2, 9, 0),
				plannedReturnAt: wibDateOffset(1, 16, 30),
				effectiveDueAt: wibDateOffset(1, 16, 30),
				status: 'BORROWED',
				verificationTokenHash: sha256('seed-verify-REQ-2026-0409'),
				qrTokenHash: sha256('seed-qr-REQ-2026-0409'),
				rejectionReason: null,
				approvedBy: secondPic.id,
				verifiedAt: wibDateOffset(-3, 13, 0),
				approvedAt: wibDateOffset(-3, 14, 20),
				checkedOutAt: wibDateOffset(-2, 9, 15),
				returnedAt: null,
				cancelledAt: null
			},
			// 4. OVERDUE (past effective due date, needs PIC follow-up)
			{
				requestCode: 'REQ-2026-0398',
				borrowerRole: 'STUDENT',
				borrowerName: 'Fajar Ramadhan',
				borrowerIdNumber: '21051204055',
				borrowerEmail: 'fajar.ramadhan@student.kampus.ac.id',
				borrowerWhatsapp: '6281298765404',
				equipmentId: mic.id,
				quantity: 1,
				purpose:
					'Perekaman narasi video demo aplikasi kompetisi Gemastik kategori Perangkat Lunak.',
				pickupAt: wibDateOffset(-5, 10, 0),
				plannedReturnAt: wibDateOffset(-1, 16, 30),
				effectiveDueAt: wibDateOffset(-1, 16, 30),
				status: 'OVERDUE',
				verificationTokenHash: sha256('seed-verify-REQ-2026-0398'),
				qrTokenHash: sha256('seed-qr-REQ-2026-0398'),
				rejectionReason: null,
				approvedBy: secondPic.id,
				verifiedAt: wibDateOffset(-6, 9, 0),
				approvedAt: wibDateOffset(-6, 10, 30),
				checkedOutAt: wibDateOffset(-5, 10, 12),
				returnedAt: null,
				cancelledAt: null
			},
			// 5. RETURNED (completed loan with full checkout & checkin BAST)
			{
				requestCode: 'REQ-2026-0405',
				borrowerRole: 'STAFF',
				borrowerName: 'Budi Santoso',
				borrowerIdNumber: '199502112020121003',
				borrowerEmail: 'budi.santoso@staf.kampus.ac.id',
				borrowerWhatsapp: '6281298765405',
				equipmentId: esp32.id,
				quantity: 3,
				purpose: 'Persiapan modul workshop IoT Smart Campus untuk mahasiswa baru Informatika.',
				pickupAt: wibDateOffset(-7, 8, 30),
				plannedReturnAt: wibDateOffset(-3, 16, 0),
				effectiveDueAt: wibDateOffset(-3, 16, 0),
				status: 'RETURNED',
				verificationTokenHash: sha256('seed-verify-REQ-2026-0405'),
				qrTokenHash: sha256('seed-qr-REQ-2026-0405'),
				rejectionReason: null,
				approvedBy: demoPic.id,
				verifiedAt: wibDateOffset(-8, 11, 0),
				approvedAt: wibDateOffset(-8, 11, 45),
				checkedOutAt: wibDateOffset(-7, 8, 45),
				returnedAt: wibDateOffset(-3, 15, 20),
				cancelledAt: null
			}
		];

		const loanByCode = new Map<string, schema.LoanRequest>();

		for (const loan of loanSeedData) {
			const [saved] = await db
				.insert(schema.loanRequests)
				.values(loan)
				.onConflictDoUpdate({
					target: schema.loanRequests.requestCode,
					set: {
						borrowerRole: loan.borrowerRole,
						borrowerName: loan.borrowerName,
						borrowerIdNumber: loan.borrowerIdNumber,
						borrowerEmail: loan.borrowerEmail,
						borrowerWhatsapp: loan.borrowerWhatsapp,
						equipmentId: loan.equipmentId,
						quantity: loan.quantity,
						purpose: loan.purpose,
						pickupAt: loan.pickupAt,
						plannedReturnAt: loan.plannedReturnAt,
						effectiveDueAt: loan.effectiveDueAt,
						status: loan.status,
						qrTokenHash: loan.qrTokenHash,
						approvedBy: loan.approvedBy,
						verifiedAt: loan.verifiedAt,
						approvedAt: loan.approvedAt,
						checkedOutAt: loan.checkedOutAt,
						returnedAt: loan.returnedAt,
						updatedAt: new Date()
					}
				})
				.returning();
			loanByCode.set(saved.requestCode, saved);
		}

		console.log(`Seeded ${loanByCode.size} sample loan requests across 5 statuses`);

		// ------------------------------------------------------------------------
		// 5. Handover Inspections (BAST records for BORROWED, OVERDUE, RETURNED)
		// ------------------------------------------------------------------------
		const reqPending = loanByCode.get('REQ-2026-0412')!;
		const reqApproved = loanByCode.get('REQ-2026-0413')!;
		const reqBorrowed = loanByCode.get('REQ-2026-0409')!;
		const reqOverdue = loanByCode.get('REQ-2026-0398')!;
		const reqReturned = loanByCode.get('REQ-2026-0405')!;

		const makeChecklist = (items: EquipmentAccessoryItem[]): InspectionChecklistItem[] =>
			items.map((item) => ({
				itemName: item.name,
				expectedQuantity: item.quantity,
				checked: true
			}));

		const inspectionSeedData: Array<Omit<NewHandoverInspection, 'id'>> = [
			{
				requestId: reqBorrowed.id,
				type: 'CHECKOUT',
				checklist: makeChecklist(sony.accessories),
				conditionRating: 'EXCELLENT',
				notes: 'Unit kamera, lensa kit, 2 baterai, dan SD card 64GB dicek lengkap tanpa goresan.',
				bastPdfUrl: `/api/v1/bast/${reqBorrowed.requestCode}`,
				inspectedBy: secondPic.id,
				inspectedAt: reqBorrowed.checkedOutAt ?? wibDateOffset(-2, 9, 15)
			},
			{
				requestId: reqOverdue.id,
				type: 'CHECKOUT',
				checklist: makeChecklist(mic.accessories),
				conditionRating: 'GOOD',
				notes: 'Mikrofon, kabel XLR, stand meja, dan pop filter diserahkan dalam kondisi baik.',
				bastPdfUrl: `/api/v1/bast/${reqOverdue.requestCode}`,
				inspectedBy: secondPic.id,
				inspectedAt: reqOverdue.checkedOutAt ?? wibDateOffset(-5, 10, 12)
			},
			{
				requestId: reqReturned.id,
				type: 'CHECKOUT',
				checklist: makeChecklist(esp32.accessories),
				conditionRating: 'EXCELLENT',
				notes: '3 set kit ESP32 + sensor lengkap diperiksa sebelum diserahkan.',
				bastPdfUrl: `/api/v1/bast/${reqReturned.requestCode}`,
				inspectedBy: demoPic.id,
				inspectedAt: reqReturned.checkedOutAt ?? wibDateOffset(-7, 8, 45)
			},
			{
				requestId: reqReturned.id,
				type: 'CHECKIN',
				checklist: makeChecklist(esp32.accessories),
				conditionRating: 'EXCELLENT',
				notes: 'Seluruh 3 kit ESP32 dikembalikan tepat waktu, komponen dan kabel lengkap.',
				bastPdfUrl: `/api/v1/bast/${reqReturned.requestCode}`,
				inspectedBy: demoPic.id,
				inspectedAt: reqReturned.returnedAt ?? wibDateOffset(-3, 15, 20)
			}
		];

		for (const inspection of inspectionSeedData) {
			await db
				.insert(schema.handoverInspections)
				.values(inspection)
				.onConflictDoUpdate({
					target: [schema.handoverInspections.requestId, schema.handoverInspections.type],
					set: {
						checklist: inspection.checklist,
						conditionRating: inspection.conditionRating,
						notes: inspection.notes,
						bastPdfUrl: inspection.bastPdfUrl,
						inspectedBy: inspection.inspectedBy,
						inspectedAt: inspection.inspectedAt
					}
				});
		}

		console.log(`Seeded ${inspectionSeedData.length} handover inspection records`);

		// ------------------------------------------------------------------------
		// 6. Immutable Audit Logs (deterministic UUIDs for idempotency)
		// ------------------------------------------------------------------------
		const auditSeedData: NewAuditLog[] = [
			{
				id: '10000000-0000-4000-8000-000000000001',
				requestId: reqPending.id,
				eventType: 'EMAIL_VERIFIED',
				actorType: 'BORROWER',
				actorPicId: null,
				actorName: reqPending.borrowerName,
				summary:
					'Email kampus terverifikasi via Magic Link. Permohonan 2 unit Lenovo ThinkPad E14 Gen 4 menunggu persetujuan PIC.',
				metadata: { requestCode: reqPending.requestCode, status: 'PENDING_APPROVAL' },
				createdAt: wibDateOffset(0, 8, 30)
			},
			{
				id: '10000000-0000-4000-8000-000000000002',
				requestId: reqApproved.id,
				eventType: 'EMAIL_VERIFIED',
				actorType: 'BORROWER',
				actorPicId: null,
				actorName: reqApproved.borrowerName,
				summary: 'Email institusi terverifikasi untuk permohonan 1 unit Projector Epson EB-X06.',
				metadata: { requestCode: reqApproved.requestCode, status: 'PENDING_APPROVAL' },
				createdAt: wibDateOffset(-1, 10, 15)
			},
			{
				id: '10000000-0000-4000-8000-000000000003',
				requestId: reqApproved.id,
				eventType: 'APPROVED',
				actorType: 'PIC',
				actorPicId: demoPic.id,
				actorName: demoPic.name,
				summary:
					'Permohonan Projector Epson EB-X06 disetujui dan Tiket QR pengambilan diterbitkan ke email peminjam.',
				metadata: { requestCode: reqApproved.requestCode, status: 'APPROVED' },
				createdAt: wibDateOffset(-1, 11, 0)
			},
			{
				id: '10000000-0000-4000-8000-000000000004',
				requestId: reqBorrowed.id,
				eventType: 'APPROVED',
				actorType: 'PIC',
				actorPicId: secondPic.id,
				actorName: secondPic.name,
				summary: 'Permohonan 1 unit Sony Alpha A6400 Mirrorless disetujui untuk riset Tugas Akhir.',
				metadata: { requestCode: reqBorrowed.requestCode, status: 'APPROVED' },
				createdAt: wibDateOffset(-3, 14, 20)
			},
			{
				id: '10000000-0000-4000-8000-000000000005',
				requestId: reqBorrowed.id,
				eventType: 'CHECKOUT_BAST',
				actorType: 'PIC',
				actorPicId: secondPic.id,
				actorName: secondPic.name,
				summary:
					'Serah-terima 1 unit Sony Alpha A6400 Mirrorless selesai, 4/4 checklist aksesori lengkap.',
				metadata: {
					requestCode: reqBorrowed.requestCode,
					conditionRating: 'EXCELLENT',
					bastPdfUrl: `/api/v1/bast/${reqBorrowed.requestCode}`
				},
				createdAt: wibDateOffset(-2, 9, 15)
			},
			{
				id: '10000000-0000-4000-8000-000000000006',
				requestId: reqOverdue.id,
				eventType: 'CHECKOUT_BAST',
				actorType: 'PIC',
				actorPicId: secondPic.id,
				actorName: secondPic.name,
				summary:
					'Serah-terima 1 unit Microphone Audio-Technica AT2020 + kabel XLR & pop filter lengkap.',
				metadata: {
					requestCode: reqOverdue.requestCode,
					conditionRating: 'GOOD',
					bastPdfUrl: `/api/v1/bast/${reqOverdue.requestCode}`
				},
				createdAt: wibDateOffset(-5, 10, 12)
			},
			{
				id: '10000000-0000-4000-8000-000000000007',
				requestId: reqOverdue.id,
				eventType: 'MARKED_OVERDUE',
				actorType: 'SYSTEM',
				actorPicId: null,
				actorName: 'System Cron',
				summary:
					'Peminjaman Microphone Audio-Technica AT2020 melewati batas waktu jatuh tempo dan ditandai terlambat.',
				metadata: { requestCode: reqOverdue.requestCode, status: 'OVERDUE' },
				createdAt: wibDateOffset(0, 0, 5)
			},
			{
				id: '10000000-0000-4000-8000-000000000008',
				requestId: reqReturned.id,
				eventType: 'APPROVED',
				actorType: 'PIC',
				actorPicId: demoPic.id,
				actorName: demoPic.name,
				summary: 'Permohonan 3 unit ESP32 Microcontroller Kit disetujui untuk workshop IoT.',
				metadata: { requestCode: reqReturned.requestCode, status: 'APPROVED' },
				createdAt: wibDateOffset(-8, 11, 45)
			},
			{
				id: '10000000-0000-4000-8000-000000000009',
				requestId: reqReturned.id,
				eventType: 'CHECKOUT_BAST',
				actorType: 'PIC',
				actorPicId: demoPic.id,
				actorName: demoPic.name,
				summary: 'Serah-terima 3 unit ESP32 Microcontroller Kit + sensor lengkap.',
				metadata: {
					requestCode: reqReturned.requestCode,
					conditionRating: 'EXCELLENT',
					bastPdfUrl: `/api/v1/bast/${reqReturned.requestCode}`
				},
				createdAt: wibDateOffset(-7, 8, 45)
			},
			{
				id: '10000000-0000-4000-8000-000000000010',
				requestId: reqReturned.id,
				eventType: 'RETURNED',
				actorType: 'PIC',
				actorPicId: demoPic.id,
				actorName: demoPic.name,
				summary:
					'Pengembalian 3 unit ESP32 Microcontroller Kit selesai tepat waktu, kondisi fisik Sangat Baik.',
				metadata: {
					requestCode: reqReturned.requestCode,
					conditionRating: 'EXCELLENT',
					bastPdfUrl: `/api/v1/bast/${reqReturned.requestCode}`
				},
				createdAt: wibDateOffset(-3, 15, 20)
			}
		];

		await db.insert(schema.auditLogs).values(auditSeedData).onConflictDoNothing({
			target: schema.auditLogs.id
		});

		console.log(`Seeded ${auditSeedData.length} audit log entries (idempotent)`);
		console.log('SIPERALAB database seeding completed successfully.');
	} finally {
		await client.end();
	}
}

seed().catch((error: unknown) => {
	console.error('Failed to seed SIPERALAB database:', error);
	process.exit(1);
});
