import type { Order, Company, Summary, Profile } from './customer-po';
import type { Carton, Issuer, Shipment } from './cartons';
import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/api';

class ApiClient {
  async costs<T>(path = '', data?: unknown): Promise<T> {
    const url = '/production/costs' + path;
    const response = data === undefined ? await this.client.get(url) : await this.client.post(url, data);
    return response.data.data;
  }

  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: API_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth token
    this.client.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        if (typeof window !== 'undefined') {
          const token = localStorage.getItem('token');
          if (token) {
            config.headers.Authorization = `Bearer ${token}`;
          }
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor to handle errors
    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        const status = error.response?.status;
        const requestUrl = error.config?.url ?? '';
        const isAuthLogin = requestUrl.includes('/auth/login');
        const isAuthRegister = requestUrl.includes('/auth/register');

        // Jangan redirect saat login/register gagal — biarkan form menampilkan error
        if (status === 401 && !isAuthLogin && !isAuthRegister) {
          if (typeof window !== 'undefined') {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            const onLoginPage = window.location.pathname === '/login';
            if (!onLoginPage) {
              window.location.href = '/login';
            }
          }
        }
        return Promise.reject(error);
      }
    );
  }

  async customerPOs(): Promise<Summary[]> {
    return (await this.client.get('/sales/customer-pos')).data.data;
  }
  async customerPO(id:string,version?:number):Promise<Order> {
    const suffix=version ? '/archive/'+version : '';
    return (await this.client.get('/sales/customer-pos/'+id+suffix)).data.data;
  }
  async savePO(order:Order):Promise<Order> {
    const {id,number,invoiceNo,revision,customerId,payload}=order;
    const data={number,invoiceNo,revision,customerId,payload:{...payload,customerName:undefined,lines:payload.lines.map(line=>({...line,reports:undefined}))}};
    return (await (id ? this.client.put('/sales/customer-pos/'+id,data) : this.client.post('/sales/customer-pos',data))).data.data;
  }
  async changePO(order:Order, action:'finalize'|'revise'):Promise<Order> {
    return (await this.client.post('/sales/customer-pos/'+order.id+'/'+action,{revision:order.revision})).data.data;
  }
  async exportProfiles():Promise<Profile[]> {
    return (await this.client.get('/sales/customer-pos/companies')).data.data;
  }
  async saveProfile(profile:Company,id?:string):Promise<Profile> {
    const url='/sales/customer-pos/companies';
    return (await (id?this.client.put(url+'/'+id,profile):this.client.post(url,profile))).data.data;
  }

  // Auth
  async login(email: string, password: string) {
    const response = await this.client.post('/auth/login', { email, password });
    const body = response.data as {
      data?: { access_token: string; user: unknown };
      access_token?: string;
      user?: unknown;
    };
    return body?.data ?? body;
  }

  async register(data: { email: string; password: string; fullName: string; roleName?: string }) {
    const response = await this.client.post('/auth/register', data);
    return response.data;
  }

  async getProfile() {
    const response = await this.client.get('/auth/profile');
    return response.data;
  }

  // Inventory - Dashboard
  async getDashboardStats() {
    const response = await this.client.get('/inventory/dashboard');
    return response.data;
  }

  // Inventory - Warehouses
  async getWarehouses() {
    const response = await this.client.get('/inventory/warehouses');
    return response.data;
  }

  async getWarehouse(id: string) {
    const response = await this.client.get(`/inventory/warehouses/${id}`);
    return response.data;
  }

  async createWarehouse(data: { code: string; name: string; location?: string }) {
    const response = await this.client.post('/inventory/warehouses', data);
    return response.data;
  }

  async updateWarehouse(id: string, data: { name?: string; location?: string; isActive?: boolean }) {
    const response = await this.client.put(`/inventory/warehouses/${id}`, data);
    return response.data;
  }

  async deleteWarehouse(id: string) {
    const response = await this.client.delete(`/inventory/warehouses/${id}`);
    return response.data;
  }

  // Inventory - Categories
  async getCategories() {
    const response = await this.client.get('/inventory/categories');
    return response.data;
  }

  async createCategory(data: { name: string; description?: string }) {
    const response = await this.client.post('/inventory/categories', data);
    return response.data;
  }

  // Inventory - Units
  async getUnits() {
    const response = await this.client.get('/inventory/units');
    return response.data;
  }

  // Inventory - Products
  async getProducts(params?: {
    categoryId?: string;
    search?: string;
    limit?: number;
    page?: number;
    procurementItemsOnly?: boolean;
    finishedGoodsOnly?: boolean;
    semiFinishedGoodsOnly?: boolean;
  }) {
    const response = await this.client.get('/inventory/products', { params });
    return response.data;
  }

  async getProduct(id: string) {
    const response = await this.client.get(`/inventory/products/${id}`);
    return response.data;
  }

  async createProduct(data: {
    productionProcess?: string | null;
    cartons?: Carton[];
    name: string;
    categoryId: string;
    unitId: string;
    purchasePrice: number;
    salePrice?: number;
  }) {
    const response = await this.client.post('/inventory/products', data);
    return response.data;
  }

  async updateProduct(id: string, data: Partial<{
    productionProcess?: string | null;
    cartons?: Carton[];
    name: string;
    categoryId: string;
    unitId: string;
    purchasePrice: number;
    salePrice: number;
  }>) {
    const response = await this.client.put(`/inventory/products/${id}`, data);
    return response.data;
  }

  async deleteProduct(id: string) {
    const response = await this.client.delete(`/inventory/products/${id}`);
    return response.data;
  }

  // Inventory - Stock
  async getStock(params?: {
    productId?: string;
    warehouseId?: string;
    search?: string;
    limit?: number;
    page?: number;
    procurementItemsOnly?: boolean;
    finishedGoodsOnly?: boolean;
    semiFinishedGoodsOnly?: boolean;
  }) {
    const response = await this.client.get('/inventory/stock', { params });
    return response.data;
  }

  async getLowStock(warehouseId?: string) {
    const response = await this.client.get('/inventory/stock/low', { params: { warehouseId } });
    return response.data;
  }

  // Inventory - Stock Movements
  async getStockMovements(params?: { productId?: string; warehouseId?: string }) {
    const response = await this.client.get('/inventory/movements', { params });
    return response.data;
  }

  async createStockMovement(data: {
    productId: string;
    warehouseId: string;
    type: 'INBOUND' | 'OUTBOUND' | 'ADJUSTMENT' | 'PRODUCTION_USE' | 'PRODUCTION_FINISH';
    quantity: number;
    referenceId?: string;
  }) {
    const response = await this.client.post('/inventory/movements', data);
    return response.data;
  }

  // --- SALES ORDERS ---
  async getCustomers() {
    const response = await this.client.get('/sales/customers');
    return response.data;
  }

  async createCustomer(data: { name: string; email?: string; phone?: string }) {
    const response = await this.client.post('/sales/customers', data);
    return response.data;
  }

  async getSalesOrders() {
    const response = await this.client.get('/sales/orders');
    return response.data;
  }

  async getSalesOrder(id: string) {
    const response = await this.client.get(`/sales/orders/${id}`);
    return response.data;
  }

  async createSalesOrder(data: {
    customerId: string;
    expectedDeliveryDate?: string;
    items: { productId: string; quantity: number; price: number }[];
  }) {
    const response = await this.client.post('/sales/orders', data);
    return response.data;
  }

  async updateSalesOrderStatus(
    id: string,
    data: {
      status: 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'COMPLETED' | 'CANCELLED';
      shippingDate?: string;
      receivedDate?: string;
      productReviewDate?: string;
      poReceivedDate?: string;
    }
  ) {
    const response = await this.client.patch(`/sales/orders/${id}/status`, data);
    return response.data;
  }

  async getInvoices() {
    const response = await this.client.get('/sales/invoices');
    return response.data;
  }

  async getInvoice(id: string) {
    const response = await this.client.get(`/sales/invoices/${id}`);
    return response.data;
  }

  async createInvoice(data: {
    proforma?: boolean;
    issuer?: Issuer;
    shipment?: Shipment;
    customerId: string;
    date: string;
    salesOrderId?: string;
    status?: 'DRAFT' | 'ISSUED' | 'PAID' | 'CANCELLED';
    notes?: string;
    items: { productId: string; quantity: number; unitPrice: number; carton?: Carton }[];
  }) {
    const response = await this.client.post('/sales/invoices', data);
    return response.data;
  }

  async updateInvoice(
    id: string,
    data: Partial<{
      customerId: string;
      date: string;
      salesOrderId: string;
      status: 'DRAFT' | 'ISSUED' | 'PAID' | 'CANCELLED';
      notes: string;
      items: { productId: string; quantity: number; unitPrice: number }[];
    }>,
  ) {
    const response = await this.client.put(`/sales/invoices/${id}`, data);
    return response.data;
  }

  async deleteInvoice(id: string) {
    const response = await this.client.delete(`/sales/invoices/${id}`);
    return response.data;
  }

  async patchSalesOrderMilestones(
    id: string,
    data: {
      expectedDeliveryDate?: string | null;
      shippingDate?: string;
      receivedDate?: string;
      productReviewDate?: string;
      poReceivedDate?: string;
    }
  ) {
    const response = await this.client.patch(`/sales/orders/${id}/milestones`, data);
    return response.data;
  }

  // Production - BOM
  async getBOMs() {
    const response = await this.client.get('/production/bom');
    return response.data;
  }

  async getBOM(id: string) {
    const response = await this.client.get(`/production/bom/${id}`);
    return response.data;
  }

  async createBOM(data: { productId: string; items: { materialId: string; quantity: number }[] }) {
    const response = await this.client.post('/production/bom', data);
    return response.data;
  }

  async deleteBOM(id: string) {
    const response = await this.client.delete(`/production/bom/${id}`);
    return response.data;
  }

  /** Hapus satu material dari BOM (satu baris item) */
  async deleteBOMItem(itemId: string) {
    const response = await this.client.delete(`/production/bom/items/${itemId}`);
    return response.data;
  }

  // Production - Orders
  async getProductionOrders() {
    const response = await this.client.get('/production/orders');
    return response.data;
  }

  async getProductionOrder(id: string) {
    const response = await this.client.get(`/production/orders/${id}`);
    return response.data;
  }

  async createProductionOrder(data: {
    bomId: string;
    quantity: number;
    scheduledDate?: string;
    plannedEndDate?: string;
    notes?: string;
  }) {
    const response = await this.client.post('/production/orders', data);
    return response.data;
  }

  async updateProductionOrder(id: string, data: Partial<{
    quantity: number;
    status: string;
    plannedStartDate: string;
    plannedEndDate: string;
    notes: string;
  }>) {
    const response = await this.client.put(`/production/orders/${id}`, data);
    return response.data;
  }

  async startProduction(id: string, warehouseId: string) {
    const response = await this.client.post(`/production/orders/${id}/start`, { warehouseId });
    return response.data;
  }

  async completeProduction(id: string, warehouseId: string) {
    const response = await this.client.post(`/production/orders/${id}/complete`, { warehouseId });
    return response.data;
  }

  async getProductHpp(productId: string) {
    const response = await this.client.get(`/production/products/${productId}/hpp`);
    return response.data;
  }

  async reportOrders(): Promise<import('./work-reports').OrderRef[]> {
    return (await this.client.get('/production/work-reports')).data.data;
  }

  async reportOrder(id: string): Promise<import('./work-reports').ReportOrder> {
    return (await this.client.get('/production/work-reports/' + id)).data.data;
  }

  async saveReport(id: string, kind: 'production' | 'packing', data: object) {
    return this.client.put('/production/work-reports/' + id + '/' + kind, data);
  }

  // Production - Laporan Packaging
  async getPackagingReports(params?: { from?: string; to?: string }) {
    const searchParams = params?.from || params?.to
      ? new URLSearchParams()
      : null;
    if (params?.from) searchParams?.set('from', params.from);
    if (params?.to) searchParams?.set('to', params.to);
    const url = searchParams
      ? `/production/packaging-reports?${searchParams.toString()}`
      : '/production/packaging-reports';
    const response = await this.client.get(url);
    return response.data;
  }

  async getPackagingReport(id: string) {
    const response = await this.client.get(`/production/packaging-reports/${id}`);
    return response.data;
  }

  async createPackagingReport(data: {
    date: string;
    aktivitas: string;
    tenagaPerempuan?: number;
    tenagaLaki?: number;
    hasilPackaging?: number;
    hpp?: number;
  }) {
    const response = await this.client.post('/production/packaging-reports', data);
    return response.data;
  }

  async updatePackagingReport(
    id: string,
    data: Partial<{
      date: string;
      aktivitas: string;
      tenagaPerempuan: number;
      tenagaLaki: number;
      hasilPackaging: number;
      hpp: number;
    }>,
  ) {
    const response = await this.client.put(`/production/packaging-reports/${id}`, data);
    return response.data;
  }

  async deletePackagingReport(id: string) {
    const response = await this.client.delete(`/production/packaging-reports/${id}`);
    return response.data;
  }

  // Production - Suppliers
  async getSuppliers() {
    const response = await this.client.get('/production/suppliers');
    return response.data;
  }

  async getSupplier(id: string) {
    const response = await this.client.get(`/production/suppliers/${id}`);
    return response.data;
  }

  async createSupplier(data: {
    code: string;
    name: string;
    contactPerson?: string;
    email?: string;
    phone?: string;
    address?: string;
  }) {
    const response = await this.client.post('/production/suppliers', data);
    return response.data;
  }

  async updateSupplier(id: string, data: Partial<{
    name: string;
    contactPerson: string;
    email: string;
    phone: string;
    address: string;
    isActive: boolean;
  }>) {
    const response = await this.client.put(`/production/suppliers/${id}`, data);
    return response.data;
  }

  async deleteSupplier(id: string) {
    const response = await this.client.delete(`/production/suppliers/${id}`);
    return response.data;
  }

  // Production - Purchase Orders
  async getPurchaseOrders() {
    const response = await this.client.get('/production/purchase-orders');
    return response.data;
  }

  async getPurchaseOrder(id: string) {
    const response = await this.client.get(`/production/purchase-orders/${id}`);
    return response.data;
  }

  async createPurchaseOrder(data: {
    supplierId: string;
    title?: string;
    expectedDeliveryDate?: string;
    notes?: string;
    items: {
      productId: string;
      quantity: number;
      unitPrice: number;
      unitsPerCarton: number;
      volumePerCartonM3?: number;
      volumeAllCartonM3?: number;
    }[];
  }) {
    const response = await this.client.post('/production/purchase-orders', data);
    return response.data;
  }

  async updatePurchaseOrderStatus(id: string, status: string, warehouseId?: string) {
    const response = await this.client.put(
      `/production/purchase-orders/${id}/status`,
      { status },
      { params: { warehouseId } }
    );
    return response.data;
  }

  // AI Agent
  async aiChat(question: string, context?: string) {
    const response = await this.client.post('/ai/chat', { question, context });
    return response.data;
  }

  async aiAnalyzeInventory(query: string) {
    const response = await this.client.post('/ai/analyze/inventory', { query });
    return response.data;
  }

  async aiAnalyzeProduction(query: string) {
    const response = await this.client.post('/ai/analyze/production', { query });
    return response.data;
  }

  async aiTextToSQL(naturalLanguageQuery: string) {
    const response = await this.client.post('/ai/query', { naturalLanguageQuery });
    return response.data;
  }
}

export const api = new ApiClient();
