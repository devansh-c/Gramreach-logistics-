import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  IndianRupee,
  LifeBuoy,
  Loader2,
  Lock,
  Save,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  adminAssignExecutiveToBooking,
  adminSaveBranch,
  adminSaveEmployee,
  adminSaveRateAndAppConfig,
  adminUpdateSupportTicketStatus,
  BOOTSTRAPPED_ADMIN_EMAIL,
  employeeAdvanceShipmentStage,
  subscribeAllBookingsAdmin,
  subscribeAllBranches,
  subscribeAllEmployeesAdmin,
  subscribeAllSupportTicketsAdmin,
} from '../lib/ecosystemService';
import { formatInr, formatWeightKg } from '../lib/currency';
import { StatusIndicator } from '../components/HomeDashboard';
import { CustomSelect } from '../components/CustomSelect';
import {
  SHIPMENT_STAGES,
  type BookingRecord,
  type BranchRecord,
  type EmployeeRecord,
  type ShipmentStatus,
  type SupportTicketRecord,
} from '../types/logistics';

export function AdminPanelApp() {
  const {
    user,
    authReady,
    publicConfig,
    ratePerKg,
    refreshRateConfig,
    setShowAuthModal,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<'orders' | 'pricing' | 'fleet' | 'support'>('orders');
  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [assignSelections, setAssignSelections] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Live Rate & App Config Form
  const [rateInput, setRateInput] = useState(String(ratePerKg));
  const [supportPhone, setSupportPhone] = useState(
    publicConfig?.support.supportPhone || '+91 1800-202-4726'
  );
  const [whatsappNumber, setWhatsappNumber] = useState(
    publicConfig?.support.whatsappNumber || '919876543210'
  );
  const [supportEmail, setSupportEmail] = useState(
    publicConfig?.support.supportEmail || 'care@gramreachlogistics.in'
  );
  const [workingHours, setWorkingHours] = useState(
    publicConfig?.support.workingHours || 'Mon – Sun, 7:00 AM to 10:00 PM IST'
  );
  const [savingConfig, setSavingConfig] = useState(false);

  // Add Employee Form
  const [empUid, setEmpUid] = useState('');
  const [empName, setEmpName] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empBranch, setEmpBranch] = useState('BR-DEL-01');
  const [empVehicle, setEmpVehicle] = useState('');
  const [savingEmp, setSavingEmp] = useState(false);

  // Add Branch Form
  const [brCode, setBrCode] = useState('');
  const [brName, setBrName] = useState('');
  const [brCity, setBrCity] = useState('');
  const [brState, setBrState] = useState('');
  const [brPin, setBrPin] = useState('');
  const [savingBr, setSavingBr] = useState(false);

  const isAuthorizedAdmin = Boolean(
    user?.email &&
      user.emailVerified &&
      user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  useEffect(() => {
    setRateInput(String(ratePerKg));
  }, [ratePerKg]);

  useEffect(() => {
    if (!authReady || !isAuthorizedAdmin) {
      setAllBookings([]);
      setEmployees([]);
      setBranches([]);
      setTickets([]);
      return;
    }

    const unsubs = [
      subscribeAllBookingsAdmin(setAllBookings),
      subscribeAllEmployeesAdmin(setEmployees),
      subscribeAllBranches(setBranches),
      subscribeAllSupportTicketsAdmin(setTickets),
    ];
    return () => unsubs.forEach((u) => u());
  }, [authReady, isAuthorizedAdmin]);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.isActive),
    [employees]
  );

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allBookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.awbNumber.toLowerCase().includes(q) ||
        b.bookingId.toLowerCase().includes(q) ||
        b.pickupAddress.city.toLowerCase().includes(q) ||
        b.deliveryAddress.city.toLowerCase().includes(q) ||
        b.pickupAddress.contactName.toLowerCase().includes(q) ||
        b.deliveryAddress.contactName.toLowerCase().includes(q)
      );
    });
  }, [allBookings, searchTerm, statusFilter]);

  const kpis = useMemo(() => {
    const active = allBookings.filter(
      (b) => b.status !== 'delivered' && b.status !== 'cancelled'
    ).length;
    const delivered = allBookings.filter((b) => b.status === 'delivered').length;
    const gmv = allBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);
    const openTickets = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
    return { active, delivered, gmv, openTickets };
  }, [allBookings, tickets]);

  const handleAssignExecutive = async (booking: BookingRecord) => {
    const selectedUid = assignSelections[booking.bookingId];
    const emp = activeEmployees.find((e) => e.uid === selectedUid);
    if (!emp) {
      showToast('Select an active delivery executive first.', 'error');
      return;
    }
    setBusyOrderId(booking.bookingId);
    try {
      await adminAssignExecutiveToBooking({ booking, employee: emp });
      showToast(`Assigned ${emp.fullName} to ${booking.awbNumber}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to assign executive.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAdminStatusChange = async (booking: BookingRecord, nextStatus: ShipmentStatus) => {
    setBusyOrderId(booking.bookingId);
    try {
      await employeeAdvanceShipmentStage({
        booking,
        nextStatus,
        locationLabel: `${booking.deliveryAddress.city} Hub (${booking.deliveryAddress.pincode})`,
        updatedByRole: 'admin',
      });
      showToast(`Updated ${booking.awbNumber} to ${nextStatus.replace(/_/g, ' ')}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSavePricingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericRate = Number(rateInput);
    if (!Number.isFinite(numericRate) || numericRate <= 0 || numericRate > 10000) {
      showToast('Enter a valid positive shipping rate per KG.', 'error');
      return;
    }
    setSavingConfig(true);
    try {
      await adminSaveRateAndAppConfig({
        flatRatePerKg: numericRate,
        supportPhone,
        whatsappNumber,
        supportEmail,
        workingHours,
      });
      await refreshRateConfig();
      showToast(`Live shipping rate updated to ${formatInr(numericRate)}/KG across all apps!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save pricing configuration.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empUid.trim() || !empName.trim() || !empPhone.trim()) {
      showToast('Enter UID, full name, and phone number.', 'error');
      return;
    }
    setSavingEmp(true);
    try {
      await adminSaveEmployee({
        uid: empUid.trim(),
        fullName: empName.trim(),
        phone: empPhone.trim(),
        role: 'delivery_boy',
        branchId: empBranch.trim() || 'BR-DEL-01',
        vehicleNumber: empVehicle.trim(),
        isActive: true,
      });
      setEmpUid('');
      setEmpName('');
      setEmpPhone('');
      setEmpVehicle('');
      showToast('Delivery executive saved in Firestore.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save executive.', 'error');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brCode.trim() || !brName.trim() || !/^[1-9]\d{5}$/.test(brPin.trim())) {
      showToast('Enter valid branch code, name, and 6-digit PIN code.', 'error');
      return;
    }
    setSavingBr(true);
    try {
      await adminSaveBranch({
        branchCode: brCode.trim(),
        name: brName.trim(),
        city: brCity.trim() || 'Regional City',
        state: brState.trim() || 'India',
        pincode: brPin.trim(),
        isActive: true,
      });
      setBrCode('');
      setBrName('');
      setBrCity('');
      setBrState('');
      setBrPin('');
      showToast('Branch hub saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save branch.', 'error');
    } finally {
      setSavingBr(false);
    }
  };

  if (!user || !isAuthorizedAdmin) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B]">
          <Lock className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-[#0F1F18]">
          GramReach Admin Panel
        </h1>
        <p className="mt-2 text-sm text-[#4A6156]">
          Restricted to authorized GramReach Operations Administrators ({BOOTSTRAPPED_ADMIN_EMAIL}). Sign in with your verified Admin email account to manage all shipments, executives, branches, and the live ₹/KG shipping rate.
        </p>
        <button
          type="button"
          onClick={() => setShowAuthModal(true)}
          className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-6 text-sm font-bold text-white hover:bg-[#022C22]"
        >
          <ShieldCheck className="h-4 w-4" />
          {user ? 'Switch to Admin Account' : 'Sign In as Admin'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Admin Header */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-emerald-300">
            GramReach Logistics · Central Operations Admin Panel
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold">
            Network Control &amp; Dispatch Center
          </h1>
          <p className="mt-1 text-xs text-emerald-100/85">
            Signed in as {user.email} · Active Flat Rate: <strong>{formatInr(ratePerKg)}/KG</strong>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-4">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-lg font-extrabold tabular-nums">{allBookings.length}</p>
            <p className="text-[10px] text-emerald-200">Total Orders</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-lg font-extrabold tabular-nums">{kpis.active}</p>
            <p className="text-[10px] text-emerald-200">Active</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-base font-extrabold tabular-nums">{formatInr(kpis.gmv)}</p>
            <p className="text-[10px] text-emerald-200">Freight Vol.</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="font-mono text-lg font-extrabold tabular-nums">{kpis.openTickets}</p>
            <p className="text-[10px] text-emerald-200">Open Tickets</p>
          </div>
        </div>
      </section>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'orders' as const, label: `All Shipments (${allBookings.length})`, icon: UserCheck },
          { id: 'pricing' as const, label: `Shipping Rate (${formatInr(ratePerKg)}/KG)`, icon: IndianRupee },
          { id: 'fleet' as const, label: `Fleet (${employees.length}) & Hubs (${branches.length})`, icon: Users },
          { id: 'support' as const, label: `Support Tickets (${tickets.length})`, icon: LifeBuoy },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors ${
                tab === item.id
                  ? 'bg-[#064E3B] text-white'
                  : 'border border-[#D4E0D9] bg-white text-[#33463D] hover:bg-[#ECFDF5]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ALL SHIPMENTS & DISPATCH ASSIGNMENT */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4">
            <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3">
              <Search className="h-4 w-4 text-[#6C8277]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search AWB, Booking ID, city, or customer..."
                className="w-full bg-transparent px-2.5 py-2 text-xs outline-none"
              />
            </div>
            <CustomSelect
              title="Filter by Shipment Status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All Statuses' },
                ...SHIPMENT_STAGES.map((s) => ({ value: s.key, label: s.label })),
                { value: 'cancelled', label: 'Cancelled' },
              ]}
              className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 text-xs font-semibold text-[#0F1F18] hover:border-[#16A34A]"
            />
          </div>

          {filteredBookings.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center text-xs text-[#52685D]">
              No matching shipments found.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBookings.map((b) => (
                <div
                  key={b.bookingId}
                  className="rounded-3xl border border-[#E2EAE5] bg-white p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#064E3B]">{b.awbNumber}</span>
                        <span className="rounded-md bg-[#EEF3F0] px-2 py-0.5 text-[10px] font-bold uppercase text-[#33463D]">
                          {b.sourceApp === 'merchant_app' ? 'Merchant' : 'Customer'}
                        </span>
                        <StatusIndicator status={b.status} />
                      </div>
                      <p className="mt-1 text-sm font-bold text-[#0F1F18]">
                        {b.pickupAddress.city} ({b.pickupAddress.pincode}) → {b.deliveryAddress.city} ({b.deliveryAddress.pincode})
                      </p>
                      <p className="text-xs text-[#52685D] tabular-nums">
                        {formatWeightKg(b.parcelSummary.actualWeightKg)} KG · {formatInr(b.pricing.totalAmount)} ({b.paymentMethod.toUpperCase()}) ·{' '}
                        {b.assignedEmployeeName ? `Assigned: ${b.assignedEmployeeName}` : 'Unassigned'}
                      </p>
                    </div>

                    {/* Controls: Assign Executive + Stage Selector */}
                    <div className="flex flex-wrap items-center gap-2">
                      <CustomSelect
                        title="Select Delivery Executive"
                        placeholder="Select Executive..."
                        value={assignSelections[b.bookingId] || b.assignedEmployeeId || ''}
                        onChange={(val) =>
                          setAssignSelections((prev) => ({
                            ...prev,
                            [b.bookingId]: val,
                          }))
                        }
                        options={[
                          { value: '', label: 'Select Executive...' },
                          ...activeEmployees.map((emp) => ({
                            value: emp.uid,
                            label: `${emp.fullName} (${emp.branchId})`,
                          })),
                        ]}
                        className="min-h-[38px] rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 text-xs font-medium text-[#0F1F18] hover:border-[#16A34A]"
                      />

                      <button
                        type="button"
                        disabled={busyOrderId === b.bookingId || activeEmployees.length === 0}
                        onClick={() => handleAssignExecutive(b)}
                        className="min-h-[38px] rounded-xl bg-[#064E3B] px-3.5 text-xs font-bold text-white hover:bg-[#022C22] disabled:opacity-50"
                      >
                        Assign
                      </button>

                      <CustomSelect
                        title="Update Shipment Stage"
                        disabled={busyOrderId === b.bookingId || b.status === 'cancelled'}
                        value={b.status}
                        onChange={(val) =>
                          handleAdminStatusChange(b, val as ShipmentStatus)
                        }
                        options={SHIPMENT_STAGES.map((s) => ({
                          value: s.key,
                          label: s.label,
                        }))}
                        className="min-h-[38px] rounded-xl border border-[#16A34A] bg-[#ECFDF5] px-3 text-xs font-bold text-[#064E3B]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE SHIPPING RATE & SUPPORT CONFIG */}
      {tab === 'pricing' && (
        <form
          onSubmit={handleSavePricingConfig}
          className="max-w-2xl space-y-5 rounded-3xl border border-[#E2EAE5] bg-white p-6 sm:p-7"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
              <Settings className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F1F18]">
                Flat Shipping Rate &amp; Public Configuration
              </h2>
              <p className="text-xs text-[#52685D]">
                Changes save directly to Firestore (<code className="font-mono">app_config/public</code>) and sync to the Customer Calculator &amp; Merchant App.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-[#064E3B]">
                Fixed Delivery Charge per KG (₹/KG) *
              </label>
              <div className="flex items-stretch overflow-hidden rounded-xl border border-[#16A34A] bg-[#F7FBF8]">
                <span className="flex items-center border-r border-[#D4E0D9] bg-[#ECFDF5] px-4 font-mono text-sm font-bold text-[#064E3B]">
                  ₹
                </span>
                <input
                  type="number"
                  step="any"
                  min="1"
                  max="10000"
                  required
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-full bg-transparent px-4 py-3 font-mono text-lg font-extrabold text-[#064E3B] outline-none"
                />
                <span className="flex items-center border-l border-[#D4E0D9] bg-[#ECFDF5] px-4 text-xs font-bold text-[#064E3B]">
                  PER KG
                </span>
              </div>
              <p className="mt-1 text-xs text-[#52685D]">
                Default is ₹20/KG. Example at current input: 5 KG = {formatInr((Number(rateInput) || 0) * 5)}.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Support Phone</label>
              <input
                value={supportPhone}
                onChange={(e) => setSupportPhone(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">WhatsApp Number</label>
              <input
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Support Email</label>
              <input
                type="email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#23382E]">Working Hours</label>
              <input
                value={workingHours}
                onChange={(e) => setWorkingHours(e.target.value)}
                className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#16A34A] px-6 text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
          >
            {savingConfig ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save Live Rate &amp; Settings
          </button>
        </form>
      )}

      {/* TAB 3: FLEET EXECUTIVES & BRANCH HUBS */}
      {tab === 'fleet' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Employees */}
          <div className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0F1F18]">
              <Users className="h-4 w-4 text-[#16A34A]" />
              Delivery Executives ({employees.length})
            </h2>

            <form onSubmit={handleAddEmployee} className="grid gap-2.5 sm:grid-cols-2">
              <input
                required
                value={empUid}
                onChange={(e) => setEmpUid(e.target.value)}
                placeholder="Firebase User UID *"
                className="sm:col-span-2 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                required
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Executive Full Name *"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                required
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="Phone (+91...) *"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                value={empBranch}
                onChange={(e) => setEmpBranch(e.target.value)}
                placeholder="Branch Code (e.g. BR-DEL-01)"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                value={empVehicle}
                onChange={(e) => setEmpVehicle(e.target.value)}
                placeholder="Vehicle No. (optional)"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={savingEmp}
                  className="min-h-[40px] flex-1 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white hover:bg-[#022C22]"
                >
                  {savingEmp ? 'Saving...' : 'Save Executive'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmpUid(user.uid);
                    setEmpName(user.displayName || 'Admin Field Tester');
                    setEmpPhone('+919876543210');
                  }}
                  className="min-h-[40px] rounded-xl border border-[#D4E0D9] px-3 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                >
                  Use My UID
                </button>
              </div>
            </form>

            <div className="divide-y divide-[#EEF3F0] border-t border-[#EEF3F0] pt-2">
              {employees.map((emp) => (
                <div key={emp.uid} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#0F1F18]">{emp.fullName}</p>
                    <p className="font-mono text-[11px] text-[#52685D]">
                      {emp.phone} · {emp.branchId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      adminSaveEmployee({ ...emp, isActive: !emp.isActive }).then(() =>
                        showToast(`${emp.fullName} set ${!emp.isActive ? 'Active' : 'Inactive'}.`, 'info')
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      emp.isActive
                        ? 'bg-[#ECFDF5] text-[#15803D]'
                        : 'bg-[#EEF3F0] text-[#52685D]'
                    }`}
                  >
                    {emp.isActive ? 'Active' : 'Inactive'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Branches */}
          <div className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#0F1F18]">
              <Building2 className="h-4 w-4 text-[#16A34A]" />
              Regional Branches &amp; Hubs ({branches.length})
            </h2>

            <form onSubmit={handleAddBranch} className="grid gap-2.5 sm:grid-cols-2">
              <input
                required
                value={brCode}
                onChange={(e) => setBrCode(e.target.value.toUpperCase())}
                placeholder="Branch Code (e.g. BR-DEL-01) *"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                required
                maxLength={6}
                value={brPin}
                onChange={(e) => setBrPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-Digit PIN *"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                required
                value={brName}
                onChange={(e) => setBrName(e.target.value)}
                placeholder="Hub Name (e.g. Delhi Central Hub) *"
                className="sm:col-span-2 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                value={brCity}
                onChange={(e) => setBrCity(e.target.value)}
                placeholder="City"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <input
                value={brState}
                onChange={(e) => setBrState(e.target.value)}
                placeholder="State"
                className="rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 text-xs outline-none focus:border-[#16A34A] focus:bg-white"
              />
              <button
                type="submit"
                disabled={savingBr}
                className="sm:col-span-2 min-h-[40px] rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white hover:bg-[#022C22]"
              >
                {savingBr ? 'Saving...' : 'Add / Update Branch Hub'}
              </button>
            </form>

            <div className="divide-y divide-[#EEF3F0] border-t border-[#EEF3F0] pt-2">
              {branches.map((br) => (
                <div key={br.branchCode} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#0F1F18]">
                      {br.name} <span className="font-mono text-[#064E3B]">({br.branchCode})</span>
                    </p>
                    <p className="text-[11px] text-[#52685D]">
                      {br.city}, {br.state} – {br.pincode}
                    </p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SUPPORT TICKETS */}
      {tab === 'support' && (
        <div className="space-y-3">
          {tickets.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center text-xs text-[#52685D]">
              No customer support tickets submitted yet.
            </div>
          ) : (
            tickets.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-5"
              >
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#064E3B]">
                      {t.awbNumber || t.category.replace('_', ' ')}
                    </span>
                    <span className="rounded-md bg-[#EEF3F0] px-2 py-0.5 text-[10px] font-bold uppercase text-[#33463D]">
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-[#0F1F18]">{t.subject}</p>
                  <p className="mt-1 text-xs text-[#4A6156]">{t.description}</p>
                </div>

                <CustomSelect
                  title="Update Support Ticket Status"
                  value={t.status}
                  onChange={(val) =>
                    adminUpdateSupportTicketStatus(
                      t.id,
                      val as SupportTicketRecord['status']
                    ).then(() => showToast('Support ticket status updated.', 'success'))
                  }
                  options={[
                    { value: 'open', label: 'Open' },
                    { value: 'in_progress', label: 'In Progress' },
                    { value: 'resolved', label: 'Resolved' },
                    { value: 'closed', label: 'Closed' },
                  ]}
                  className="min-h-[38px] rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 text-xs font-bold text-[#064E3B] hover:border-[#16A34A]"
                />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
