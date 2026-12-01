import { axiosClient } from '../config/axiosClient';
import { CoffeeTable, TableStatus, TableArea } from '../types';

let MOCK_TABLES: CoffeeTable[] = [
  { id: 1, tableNumber: 'B01', capacity: 2, area: 'INDOOR', status: 'AVAILABLE', description: 'Gần quầy pha chế, có ổ cắm điện', hasPowerOutlet: true },
  { id: 2, tableNumber: 'B02', capacity: 4, area: 'INDOOR', status: 'OCCUPIED', description: 'Bàn gỗ sồi, không gian ấm cúng', hasPowerOutlet: true },
  { id: 3, tableNumber: 'B03', capacity: 6, area: 'INDOOR', status: 'AVAILABLE', description: 'Bàn nhóm họp, ánh sáng vàng', hasPowerOutlet: true },
  { id: 4, tableNumber: 'B04', capacity: 2, area: 'BALCONY', status: 'AVAILABLE', description: 'Ban công thoáng mát, view phố', isWindowView: true },
  { id: 5, tableNumber: 'B05', capacity: 4, area: 'BALCONY', status: 'RESERVED', description: 'View ngắm hoàng hôn cực đẹp', isWindowView: true },
  { id: 6, tableNumber: 'B06', capacity: 8, area: 'VIP', status: 'AVAILABLE', description: 'Phòng riêng máy lạnh cao cấp, màn hình chiếu', hasPowerOutlet: true },
  { id: 7, tableNumber: 'B07', capacity: 4, area: 'OUTDOOR', status: 'AVAILABLE', description: 'Sân vườn xanh mát, nhiều cây' },
  { id: 8, tableNumber: 'B08', capacity: 2, area: 'OUTDOOR', status: 'AVAILABLE', description: 'Góc sân yên tĩnh đọc sách' },
];

function mapTable(t: any): CoffeeTable {
  const validAreas: TableArea[] = ['INDOOR', 'OUTDOOR', 'BALCONY', 'VIP'];
  let resolvedArea: TableArea = 'INDOOR';
  if (t.area && validAreas.includes(t.area)) {
    resolvedArea = t.area;
  } else {
    const rawType = String(t.type || '').toLowerCase();
    if (rawType.includes('sân vườn') || t.isOutdoor) resolvedArea = 'OUTDOOR';
    else if (rawType.includes('vip')) resolvedArea = 'VIP';
    else if (rawType.includes('gác') || rawType.includes('ban công') || rawType.includes('cửa sổ')) resolvedArea = 'BALCONY';
  }

  return {
    id: t.id,
    tableNumber: t.name || t.tableNumber || `B0${t.id}`,
    name: t.name || t.tableNumber,
    capacity: t.capacity ?? t.seats ?? 4,
    seats: t.seats ?? t.capacity ?? 4,
    area: resolvedArea,
    type: t.type,
    status: t.status || 'AVAILABLE',
    description: t.description || (t.isNearWindow ? 'Gần cửa sổ' : t.isOutdoor ? 'Sân vườn' : 'Phòng lạnh'),
    hasPowerOutlet: t.hasPowerOutlet ?? t.hasSocket ?? true,
    hasSocket: t.hasSocket ?? t.hasPowerOutlet ?? true,
    isWindowView: t.isWindowView ?? t.isNearWindow ?? false,
    isNearWindow: t.isNearWindow ?? t.isWindowView ?? false,
    isOutdoor: t.isOutdoor ?? (resolvedArea === 'OUTDOOR'),
  };
}

export class TableModel {
  static async getAllTables(): Promise<CoffeeTable[]> {
    try {
      const res = await axiosClient.get('/tables');
      if (Array.isArray(res.data)) {
        const mapped = res.data.map(mapTable);
        if (mapped.length > 0) {
          MOCK_TABLES = mapped;
        }
        return mapped;
      }
      return MOCK_TABLES;
    } catch {
      return MOCK_TABLES;
    }
  }

  static async updateTableStatus(tableId: number, status: TableStatus): Promise<CoffeeTable> {
    try {
      const res = await axiosClient.put(`/tables/${tableId}/status`, { status });
      const updated = mapTable(res.data);
      MOCK_TABLES = MOCK_TABLES.map((item) => (item.id === tableId ? updated : item));
      return updated;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      let updatedLocal: CoffeeTable | undefined;
      MOCK_TABLES = MOCK_TABLES.map((item) => {
        if (item.id === tableId) {
          updatedLocal = { ...item, status };
          return updatedLocal;
        }
        return item;
      });
      return updatedLocal || { id: tableId, tableNumber: `B0${tableId}`, capacity: 4, area: 'INDOOR', status };
    }
  }

  static async createTable(table: Partial<CoffeeTable>): Promise<CoffeeTable> {
    const cleanName = (table.tableNumber || table.name || `Bàn ${Date.now().toString().slice(-2)}`).trim();
    const seats = table.capacity || table.seats || 4;
    const area: TableArea = table.area || 'INDOOR';
    const typeLabel =
      area === 'OUTDOOR'
        ? 'Sân vườn'
        : area === 'BALCONY'
        ? 'Gác lửng'
        : area === 'VIP'
        ? 'Phòng VIP'
        : 'Phòng lạnh';
    const hasSocket = table.hasPowerOutlet !== undefined ? table.hasPowerOutlet : true;
    const isWindow = table.isWindowView || false;

    try {
      const res = await axiosClient.post('/tables', {
        name: cleanName,
        tableNumber: cleanName,
        seats,
        capacity: seats,
        area,
        type: typeLabel,
        status: table.status || 'AVAILABLE',
        isNearWindow: isWindow,
        isWindowView: isWindow,
        isOutdoor: area === 'OUTDOOR',
        hasSocket,
        hasPowerOutlet: hasSocket,
      });
      const created = mapTable(res.data);
      MOCK_TABLES = [...MOCK_TABLES, created];
      return created;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      const newT: CoffeeTable = {
        id: Date.now(),
        tableNumber: cleanName,
        capacity: seats,
        area,
        status: 'AVAILABLE',
        description: table.description || `${cleanName} - ${typeLabel}`,
        hasPowerOutlet: hasSocket,
        isWindowView: isWindow,
      };
      MOCK_TABLES = [...MOCK_TABLES, newT];
      return newT;
    }
  }
}

export default TableModel;

