import { axiosClient, isOfflineError } from '../config/axiosClient';
import { CoffeeTable, TableStatus } from '../types';

let MOCK_TABLES: CoffeeTable[] = [
  { id: 1, tableNumber: 'B01', capacity: 2, area: 'INDOOR', status: 'RESERVED', description: 'Gần quầy pha chế, có ổ cắm điện', hasPowerOutlet: true },
  { id: 2, tableNumber: 'B02', capacity: 4, area: 'INDOOR', status: 'OCCUPIED', description: 'Bàn gỗ sồi, không gian ấm cúng', hasPowerOutlet: true },
  { id: 3, tableNumber: 'B03', capacity: 6, area: 'INDOOR', status: 'RESERVED', description: 'Bàn nhóm họp, ánh sáng vàng', hasPowerOutlet: true },
  { id: 4, tableNumber: 'B04', capacity: 2, area: 'BALCONY', status: 'AVAILABLE', description: 'Ban công thoáng mát, view phố', isWindowView: true },
  { id: 5, tableNumber: 'B05', capacity: 4, area: 'BALCONY', status: 'AVAILABLE', description: 'View ngắm hoàng hôn cực đẹp', isWindowView: true },
  { id: 6, tableNumber: 'B06', capacity: 8, area: 'VIP', status: 'AVAILABLE', description: 'Phòng riêng máy lạnh cao cấp, màn hình chiếu', hasPowerOutlet: true },
  { id: 7, tableNumber: 'B07', capacity: 4, area: 'OUTDOOR', status: 'AVAILABLE', description: 'Sân vườn xanh mát, nhiều cây' },
  { id: 8, tableNumber: 'B08', capacity: 2, area: 'OUTDOOR', status: 'AVAILABLE', description: 'Góc sân yên tĩnh đọc sách' },
];

const VALID_AREAS = new Set(['INDOOR', 'OUTDOOR', 'BALCONY', 'VIP']);

const inferTableArea = (t: any): CoffeeTable['area'] => {
  if (typeof t.area === 'string' && VALID_AREAS.has(t.area)) {
    return t.area as CoffeeTable['area'];
  }
  const typeLower = (t.type || '').toLowerCase();
  if (typeLower.includes('vip')) return 'VIP';
  if (typeLower.includes('sân vườn') || t.isOutdoor) return 'OUTDOOR';
  if (typeLower.includes('gác') || typeLower.includes('ban công') || typeLower.includes('cửa sổ')) return 'BALCONY';
  return 'INDOOR';
};

export interface TableIdentity {
  tableNumber: string;
  name: string;
  key: string;
}

export const parseTableIdentity = (raw: string): TableIdentity | { error: string } => {
  const collapsed = (raw || '').trim().replace(/\s+/g, ' ');
  if (!collapsed || !/\d/.test(collapsed)) {
    return { error: 'Vui lòng đặt tên hoặc mã bàn kèm mã số (ví dụ: B09, 09, Bàn 09, VIP 01).' };
  }

  const stdMatch = /^(?:(?:bàn|ban|b)\s*-?\s*)?0*(\d+)$/i.exec(collapsed);
  if (stdMatch) {
    const num = parseInt(stdMatch[1], 10);
    if (num < 1) return { error: 'Mã số bàn phải từ 01 trở lên.' };
    const padded = num < 10 ? `0${num}` : String(num);
    const code = `B${padded}`;
    return { tableNumber: code, name: `Bàn ${padded}`, key: code };
  }

  const prefMatch = /^([^\d\s-]+(?:\s+[^\d\s-]+)*?)\s*-?\s*0*(\d+)(?:\s+(.*))?$/.exec(collapsed);
  if (prefMatch) {
    const prefix = prefMatch[1].trim();
    const num = parseInt(prefMatch[2], 10);
    if (num < 1) return { error: 'Mã số bàn phải từ 01 trở lên.' };
    const rest = (prefMatch[3] || '').trim();
    const padded = num < 10 ? `0${num}` : String(num);
    if (/^(bàn|ban|b)$/i.test(prefix)) {
      const code = `B${padded}`;
      return {
        tableNumber: code,
        name: rest ? `Bàn ${padded} ${rest}` : `Bàn ${padded}`,
        key: code,
      };
    }
    const cleanPrefix = prefix.length <= 4 && /^[A-Za-z]+$/.test(prefix) ? prefix.toUpperCase() : prefix;
    const code = `${cleanPrefix} ${padded}`;
    const keyPrefix = prefix.replace(/\s+/g, '').toLowerCase();
    return {
      tableNumber: code,
      name: rest ? `${code} ${rest}` : code,
      key: `${keyPrefix}:${padded}`,
    };
  }

  const normKey = collapsed
    .replace(/0*(\d+)/g, (_, d) => {
      const n = parseInt(d, 10);
      return n < 10 ? `0${n}` : String(n);
    })
    .replace(/\s+/g, '')
    .toLowerCase();
  return { tableNumber: collapsed.toUpperCase(), name: collapsed, key: normKey };
};

export const getTableKey = (t: Partial<CoffeeTable>): string => {
  const candidates = [t.tableNumber, t.name];
  for (const raw of candidates) {
    if (raw && /\d/.test(raw)) {
      const parsed = parseTableIdentity(raw);
      if (!('error' in parsed)) return parsed.key;
    }
  }
  return (t.tableNumber || t.name || '').trim().toLowerCase();
};

export const findDuplicateTable = (rawInput: string, tables: CoffeeTable[]): CoffeeTable | undefined => {
  const parsed = parseTableIdentity(rawInput);
  if ('error' in parsed) return undefined;
  return tables.find((t) => getTableKey(t) === parsed.key);
};

export const getNextTableCode = (tables: CoffeeTable[]): string => {
  const usedKeys = new Set(tables.map(getTableKey));
  let n = 1;
  while (true) {
    const code = `B${n < 10 ? `0${n}` : n}`;
    if (!usedKeys.has(code)) return code;
    n += 1;
  }
};

export class TableModel {
  private static mapApiTable(t: any): CoffeeTable {
    return {
      id: t.id,
      tableNumber: t.tableNumber || t.name || `B0${t.id}`,
      name: t.name || t.tableNumber,
      capacity: t.capacity || t.seats || 2,
      area: inferTableArea(t),
      status: t.status || 'AVAILABLE',
      date: t.date,
      dayBookings: Array.isArray(t.dayBookings) ? t.dayBookings : [],
      occupiedCustomerName: t.occupiedCustomerName || null,
      description: t.description || (t.isNearWindow ? 'Gần cửa sổ' : t.isOutdoor ? 'Sân vườn' : 'Phòng lạnh'),
      hasPowerOutlet: t.hasPowerOutlet !== undefined ? t.hasPowerOutlet : (t.hasSocket !== undefined ? t.hasSocket : true),
      isWindowView: t.isWindowView !== undefined ? t.isWindowView : t.isNearWindow,
    };
  }

  static async getAvailableTablesForSlot(
    date: string,
    time: string,
    guestCount: number
  ): Promise<CoffeeTable[]> {
    const res = await axiosClient.get('/tables/available', {
      params: { date, time, guestCount },
    });
    return Array.isArray(res.data) ? res.data.map((t) => TableModel.mapApiTable(t)) : [];
  }

  static async getAllTables(date?: string): Promise<CoffeeTable[]> {
    try {
      const res = await axiosClient.get('/tables', {
        params: date ? { date } : undefined,
      });
      if (Array.isArray(res.data) && res.data.length > 0) {
        return res.data.map((t: any) => TableModel.mapApiTable(t));
      }
      return res.data;
    } catch {
      return MOCK_TABLES.map((t) => ({ ...t, dayBookings: [] }));
    }
  }

  static async updateTableStatus(tableId: number, status: TableStatus): Promise<CoffeeTable> {
    try {
      const res = await axiosClient.put(`/tables/${tableId}/status`, { status });
      return res.data;
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      let updatedTable: CoffeeTable | undefined;
      MOCK_TABLES = MOCK_TABLES.map((item) => {
        if (item.id === tableId) {
          updatedTable = { ...item, status };
          return updatedTable;
        }
        return item;
      });
      return updatedTable || { id: tableId, tableNumber: `B0${tableId}`, capacity: 4, area: 'INDOOR', status };
    }
  }

  static async createTable(table: Partial<CoffeeTable>): Promise<CoffeeTable> {
    const rawCode = (table.tableNumber || table.name || getNextTableCode(MOCK_TABLES)).trim();
    const parsed = parseTableIdentity(rawCode);
    if ('error' in parsed) {
      const valErr: any = new Error(parsed.error);
      valErr.response = { status: 400, data: { detail: parsed.error } };
      throw valErr;
    }
    const cleanCode = parsed.tableNumber;
    const cleanName = parsed.name;
    const seats = table.capacity || 4;
    const area = table.area || 'INDOOR';
    const hasPowerOutlet = table.hasPowerOutlet !== undefined ? table.hasPowerOutlet : true;
    const isWindowView = table.isWindowView || false;
    const areaTypeMap: Record<CoffeeTable['area'], string> = {
      INDOOR: 'Phòng lạnh',
      OUTDOOR: 'Sân vườn',
      BALCONY: 'Gác lửng',
      VIP: 'Phòng lạnh VIP',
    };
    try {
      const res = await axiosClient.post('/tables', {
        name: cleanName,
        tableNumber: cleanCode,
        seats,
        capacity: seats,
        type: areaTypeMap[area] || 'Phòng lạnh',
        area,
        status: table.status || 'AVAILABLE',
        isNearWindow: isWindowView,
        isWindowView,
        isOutdoor: area === 'OUTDOOR',
        hasSocket: hasPowerOutlet,
        hasPowerOutlet,
      });
      return {
        id: res.data.id,
        tableNumber: res.data.tableNumber || cleanCode,
        name: res.data.name || cleanName,
        capacity: res.data.capacity || res.data.seats || seats,
        area: inferTableArea({ ...res.data, area: res.data.area || area }),
        status: res.data.status || 'AVAILABLE',
        description: res.data.description || res.data.type,
        hasPowerOutlet: res.data.hasPowerOutlet ?? res.data.hasSocket ?? hasPowerOutlet,
        isWindowView: res.data.isWindowView ?? res.data.isNearWindow ?? isWindowView,
      };
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      const dup = findDuplicateTable(cleanCode, MOCK_TABLES);
      if (dup) {
        const dupMsg = `Mã bàn ${cleanCode} đã tồn tại (${dup.name || dup.tableNumber}). Vui lòng chọn mã số khác!`;
        const dupErr: any = new Error(dupMsg);
        dupErr.response = { status: 400, data: { detail: dupMsg } };
        throw dupErr;
      }
      const newT: CoffeeTable = {
        id: Date.now(),
        tableNumber: cleanCode,
        name: cleanName,
        capacity: seats,
        area,
        status: 'AVAILABLE',
        description: table.description || `${areaTypeMap[area]} • ${seats} chỗ`,
        hasPowerOutlet,
        isWindowView,
      };
      MOCK_TABLES = [...MOCK_TABLES, { ...newT }];
      return newT;
    }
  }

  static async deleteTable(tableId: number): Promise<void> {
    try {
      await axiosClient.delete(`/tables/${tableId}`);
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      MOCK_TABLES = MOCK_TABLES.filter((t) => t.id !== tableId);
    }
  }
}

export default TableModel;

