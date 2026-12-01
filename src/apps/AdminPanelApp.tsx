import React, { useEffect, useMemo, useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  IndianRupee,
  LifeBuoy,
  Loader2,
  Lock,
  Mail,
  MapPin,
  PackagePlus,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  adminAssignExecutiveToBooking,
  adminCreateLogisticsBooking,
  adminDeleteBooking,
  adminDeleteBranch,
  adminDeleteEmployee,
  adminDeleteMerchant,
  adminDeleteSupportTicket,
  adminSaveBranch,
  adminSaveEmployee,
  adminSaveRateAndAppConfig,
  adminUpdateCustomerProfile,
  adminUpdateFullBooking,
  adminUpdateMerchant,
  adminUpdateSupportTicketStatus,
  BOOTSTRAPPED_ADMIN_EMAIL,
  employeeAdvanceShipmentStage,
  subscribeAllBookingsAdmin,
  subscribeAllBranches,
  subscribeAllCustomersAdmin,
  subscribeAllEmployeesAdmin,
  subscribeAllMerchantsAdmin,
  subscribeAllSupportTicketsAdmin,
} from '../lib/ecosystemService';
import { formatInr, formatWeightKg } from '../lib/currency';
import { downloadBookingReceipt } from '../lib/receipt';
import { StatusIndicator } from '../components/HomeDashboard';
import { CustomSelect } from '../components/CustomSelect';
import {
  SHIPMENT_STAGES,
  type BookingRecord,
  type BranchRecord,
  type CustomerProfile,
  type EmployeeRecord,
  type MerchantProfile,
  type PaymentMethod,
  type PaymentStatus,
  type ShipmentStatus,
  type SupportTicketRecord,
} from '../types/logistics';

const PAYMENT_STATUS_OPTIONS: Array<{ value: PaymentStatus; label: string }> = [
  { value: 'cod_pending', label: 'COD Pending' },
  { value: 'cod_collected', label: 'COD Collected' },
  { value: 'paid', label: 'Paid Online' },
  { value: 'pending', label: 'Pending' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'failed', label: 'Failed' },
];

const PAYMENT_METHOD_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'cod', label: 'Cash on Delivery (COD)' },
  { value: 'online', label: 'Online / Prepaid' },
];

function formatAadhaarGrouped(num: string): string {
  const clean = (num || '').replace(/\D/g, '');
  if (clean.length !== 12) return num;
  return `${clean.slice(0, 4)} ${clean.slice(4, 8)} ${clean.slice(8, 12)}`;
}

function normalizePhoneForRule(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length > 10 && digits.length <= 15) return `+${digits}`;
  return '+919876543210';
}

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

  const [tab, setTab] = useState<'orders' | 'merchants' | 'customers' | 'fleet' | 'pricing' | 'support'>('orders');
  const [allBookings, setAllBookings] = useState<BookingRecord[]>([]);
  const [merchants, setMerchants] = useState<MerchantProfile[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [merchantSearch, setMerchantSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [assignSelections, setAssignSelections] = useState<Record<string, string>>({});
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [sendingVerify, setSendingVerify] = useState(false);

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

  // Add / Edit Employee Form
  const [empUid, setEmpUid] = useState('');
  const [empName, setEmpName] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empBranch, setEmpBranch] = useState('BR-DEL-01');
  const [empVehicle, setEmpVehicle] = useState('');
  const [savingEmp, setSavingEmp] = useState(false);

  // Add / Edit Branch Form
  const [brCode, setBrCode] = useState('');
  const [brName, setBrName] = useState('');
  const [brCity, setBrCity] = useState('');
  const [brState, setBrState] = useState('');
  const [brPin, setBrPin] = useState('');
  const [savingBr, setSavingBr] = useState(false);

  // Create New Logistics Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingLogistics, setCreatingLogistics] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [newCustomerUid, setNewCustomerUid] = useState('');
  const [newSenderName, setNewSenderName] = useState('');
  const [newSenderMob, setNewSenderMob] = useState('');
  const [newSenderAddr, setNewSenderAddr] = useState('');
  const [newSenderCity, setNewSenderCity] = useState('');
  const [newSenderState, setNewSenderState] = useState('Uttar Pradesh');
  const [newSenderPin, setNewSenderPin] = useState('');
  const [newRecvName, setNewRecvName] = useState('');
  const [newRecvMob, setNewRecvMob] = useState('');
  const [newRecvAddr, setNewRecvAddr] = useState('');
  const [newRecvCity, setNewRecvCity] = useState('');
  const [newRecvState, setNewRecvState] = useState('Delhi');
  const [newRecvPin, setNewRecvPin] = useState('');
  const [newParcelType, setNewParcelType] = useState('General Parcel');
  const [newWeightKg, setNewWeightKg] = useState('2');
  const [newPkgCount, setNewPkgCount] = useState('1');
  const [newFragile, setNewFragile] = useState(false);
  const [newFreightTotal, setNewFreightTotal] = useState(String(ratePerKg * 2));
  const [newFreightCustom, setNewFreightCustom] = useState(false);
  const [newPayMethod, setNewPayMethod] = useState<PaymentMethod>('cod');
  const [newPayStatus, setNewPayStatus] = useState<PaymentStatus>('cod_pending');
  const [newInitialStatus, setNewInitialStatus] = useState<ShipmentStatus>('booking_confirmed');
  const [newEstDate, setNewEstDate] = useState('3–5 Days');
  const [newExecUid, setNewExecUid] = useState('');

  // Full Edit Shipment Modal state
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [savingEditBooking, setSavingEditBooking] = useState(false);
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [editSenderName, setEditSenderName] = useState('');
  const [editSenderMob, setEditSenderMob] = useState('');
  const [editSenderHouse, setEditSenderHouse] = useState('');
  const [editSenderStreet, setEditSenderStreet] = useState('');
  const [editSenderCity, setEditSenderCity] = useState('');
  const [editSenderState, setEditSenderState] = useState('');
  const [editSenderPin, setEditSenderPin] = useState('');
  const [editRecvName, setEditRecvName] = useState('');
  const [editRecvMob, setEditRecvMob] = useState('');
  const [editRecvHouse, setEditRecvHouse] = useState('');
  const [editRecvStreet, setEditRecvStreet] = useState('');
  const [editRecvCity, setEditRecvCity] = useState('');
  const [editRecvState, setEditRecvState] = useState('');
  const [editRecvPin, setEditRecvPin] = useState('');
  const [editParcelType, setEditParcelType] = useState('');
  const [editWeightKg, setEditWeightKg] = useState('1');
  const [editPkgCount, setEditPkgCount] = useState('1');
  const [editFragile, setEditFragile] = useState(false);
  const [editTotalAmt, setEditTotalAmt] = useState('0');
  const [editServiceName, setEditServiceName] = useState('');
  const [editEstDate, setEditEstDate] = useState('');
  const [editPayMethod, setEditPayMethod] = useState<PaymentMethod>('cod');
  const [editPayStatus, setEditPayStatus] = useState<PaymentStatus>('cod_pending');
  const [editStatus, setEditStatus] = useState<ShipmentStatus>('booking_confirmed');
  const [editExecUid, setEditExecUid] = useState('');
  const [editHubLocation, setEditHubLocation] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editCancelReason, setEditCancelReason] = useState('');

  // Edit Merchant Modal state
  const [editingMerchant, setEditingMerchant] = useState<MerchantProfile | null>(null);
  const [savingMerchant, setSavingMerchant] = useState(false);
  const [confirmDeleteMerchantUid, setConfirmDeleteMerchantUid] = useState<string | null>(null);
  const [mName, setMName] = useState('');
  const [mPin, setMPin] = useState('');
  const [mTown, setMTown] = useState('');
  const [mCity, setMCity] = useState('');
  const [mAadhaar, setMAadhaar] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mMobile, setMMobile] = useState('');
  const [mActive, setMActive] = useState(true);
  const [mApproved, setMApproved] = useState(true);

  // Edit Customer Modal state
  const [editingCustomer, setEditingCustomer] = useState<CustomerProfile | null>(null);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cNotif, setCNotif] = useState(true);

  // Inline delete confirmations for Fleet/Branches/Support
  const [confirmDeleteEmpUid, setConfirmDeleteEmpUid] = useState<string | null>(null);
  const [confirmDeleteBrCode, setConfirmDeleteBrCode] = useState<string | null>(null);
  const [confirmDeleteTicketId, setConfirmDeleteTicketId] = useState<string | null>(null);

  const isAdminEmail = Boolean(
    user?.email &&
      user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );
  const isAuthorizedAdmin = Boolean(isAdminEmail && user?.emailVerified);

  useEffect(() => {
    setRateInput(String(ratePerKg));
  }, [ratePerKg]);

  useEffect(() => {
    if (!newFreightCustom) {
      const wt = Number(newWeightKg) > 0 ? Number(newWeightKg) : 0;
      setNewFreightTotal(String(Math.max(1, Math.round(wt * ratePerKg))));
    }
  }, [newWeightKg, ratePerKg, newFreightCustom]);

  useEffect(() => {
    if (!authReady || !isAuthorizedAdmin) {
      setAllBookings([]);
      setMerchants([]);
      setCustomers([]);
      setEmployees([]);
      setBranches([]);
      setTickets([]);
      return;
    }

    const unsubs = [
      subscribeAllBookingsAdmin(setAllBookings),
      subscribeAllMerchantsAdmin(setMerchants),
      subscribeAllCustomersAdmin(setCustomers),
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
        b.deliveryAddress.contactName.toLowerCase().includes(q) ||
        (b.lastHubLocation || '').toLowerCase().includes(q)
      );
    });
  }, [allBookings, searchTerm, statusFilter]);

  const filteredMerchants = useMemo(() => {
    const q = merchantSearch.trim().toLowerCase();
    if (!q) return merchants;
    return merchants.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.town.toLowerCase().includes(q) ||
        m.city.toLowerCase().includes(q) ||
        m.pincode.includes(q) ||
        m.aadhaarNumber.includes(q)
    );
  }, [merchants, merchantSearch]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        c.uid.toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const kpis = useMemo(() => {
    const active = allBookings.filter(
      (b) => b.status !== 'delivered' && b.status !== 'cancelled'
    ).length;
    const gmv = allBookings
      .filter((b) => b.status !== 'cancelled')
      .reduce((sum, b) => sum + (b.pricing?.totalAmount || 0), 0);
    const openTickets = tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length;
    return { active, gmv, openTickets };
  }, [allBookings, tickets]);

  const openEditShipmentModal = (b: BookingRecord) => {
    setEditingBooking(b);
    setConfirmDeleteBookingId(null);
    setEditSenderName(b.pickupAddress.contactName);
    setEditSenderMob(b.pickupAddress.mobile);
    setEditSenderHouse(b.pickupAddress.houseFlat);
    setEditSenderStreet(b.pickupAddress.streetArea);
    setEditSenderCity(b.pickupAddress.city);
    setEditSenderState(b.pickupAddress.state);
    setEditSenderPin(b.pickupAddress.pincode);
    setEditRecvName(b.deliveryAddress.contactName);
    setEditRecvMob(b.deliveryAddress.mobile);
    setEditRecvHouse(b.deliveryAddress.houseFlat);
    setEditRecvStreet(b.deliveryAddress.streetArea);
    setEditRecvCity(b.deliveryAddress.city);
    setEditRecvState(b.deliveryAddress.state);
    setEditRecvPin(b.deliveryAddress.pincode);
    setEditParcelType(b.parcelSummary.parcelType);
    setEditWeightKg(String(b.parcelSummary.actualWeightKg));
    setEditPkgCount(String(b.parcelSummary.packageCount));
    setEditFragile(Boolean(b.parcelSummary.isFragile));
    setEditTotalAmt(String(b.pricing.totalAmount));
    setEditServiceName(b.serviceName);
    setEditEstDate(b.estimatedDeliveryDate);
    setEditPayMethod(b.paymentMethod);
    setEditPayStatus(b.paymentStatus);
    setEditStatus(b.status);
    setEditExecUid(b.assignedEmployeeId || '');
    setEditHubLocation(b.lastHubLocation || '');
    setEditNote('');
    setEditCancelReason(b.cancellationReason || '');
  };

  const handleSaveEditedBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    const wt = Math.max(0.1, Number(editWeightKg) || 1);
    const totalAmt = Math.max(1, Number(editTotalAmt) || 1);
    const pkg = Math.max(1, Math.round(Number(editPkgCount) || 1));

    if (!/^[1-9]\d{5}$/.test(editSenderPin.trim()) || !/^[1-9]\d{5}$/.test(editRecvPin.trim())) {
      showToast('Sender and Receiver PIN codes must be valid 6-digit numbers.', 'error');
      return;
    }

    setSavingEditBooking(true);
    try {
      const exec = employees.find((emp) => emp.uid === editExecUid) || null;
      await adminUpdateFullBooking({
        booking: editingBooking,
        pickupAddress: {
          ...editingBooking.pickupAddress,
          contactName: editSenderName.trim(),
          mobile: normalizePhoneForRule(editSenderMob),
          houseFlat: editSenderHouse.trim() || 'Pickup Point',
          streetArea: editSenderStreet.trim() || editSenderCity.trim(),
          city: editSenderCity.trim(),
          state: editSenderState.trim() || 'India',
          pincode: editSenderPin.trim(),
        },
        deliveryAddress: {
          ...editingBooking.deliveryAddress,
          contactName: editRecvName.trim(),
          mobile: normalizePhoneForRule(editRecvMob),
          houseFlat: editRecvHouse.trim() || 'Delivery Point',
          streetArea: editRecvStreet.trim() || editRecvCity.trim(),
          city: editRecvCity.trim(),
          state: editRecvState.trim() || 'India',
          pincode: editRecvPin.trim(),
        },
        parcelSummary: {
          ...editingBooking.parcelSummary,
          parcelType: editParcelType.trim() || 'General Parcel',
          actualWeightKg: wt,
          chargeableWeightKg: wt,
          packageCount: pkg,
          isFragile: editFragile,
        },
        pricing: {
          ...editingBooking.pricing,
          weightCharge: totalAmt,
          subtotal: totalAmt,
          totalAmount: totalAmt,
        },
        paymentMethod: editPayMethod,
        paymentStatus: editPayStatus,
        status: editStatus,
        estimatedDeliveryDate: editEstDate.trim() || '3–5 Days',
        serviceName: editServiceName.trim() || 'GramReach Express Logistics',
        lastHubLocation: editHubLocation.trim(),
        cancellationReason: editCancelReason.trim(),
        assignedEmployee: editExecUid ? exec : null,
        note: editNote.trim() || undefined,
      });
      showToast(`Updated shipment ${editingBooking.awbNumber}.`, 'success');
      setEditingBooking(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save shipment updates.', 'error');
    } finally {
      setSavingEditBooking(false);
    }
  };

  const handleCreateNewLogistics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setCreateErr(null);

    if (!newSenderName.trim() || !newSenderCity.trim() || !/^[1-9]\d{5}$/.test(newSenderPin.trim())) {
      setCreateErr('Enter valid Sender Name, City, and 6-digit PIN Code.');
      return;
    }
    if (!newRecvName.trim() || !newRecvCity.trim() || !/^[1-9]\d{5}$/.test(newRecvPin.trim())) {
      setCreateErr('Enter valid Receiver Name, City, and 6-digit PIN Code.');
      return;
    }

    const wt = Math.max(0.1, Number(newWeightKg) || 1);
    const totalAmt = Math.max(1, Number(newFreightTotal) || Math.round(wt * ratePerKg));
    const pkg = Math.max(1, Math.round(Number(newPkgCount) || 1));
    const exec = employees.find((emp) => emp.uid === newExecUid) || null;

    setCreatingLogistics(true);
    try {
      const created = await adminCreateLogisticsBooking({
        customerId: newCustomerUid || user.uid,
        pickupAddress: {
          contactName: newSenderName.trim(),
          mobile: normalizePhoneForRule(newSenderMob),
          houseFlat: newSenderAddr.trim() || 'Sender Hub',
          streetArea: newSenderAddr.trim() || newSenderCity.trim(),
          landmark: '',
          city: newSenderCity.trim(),
          state: newSenderState.trim() || 'India',
          pincode: newSenderPin.trim(),
          instructions: 'Created from Admin Panel',
        },
        deliveryAddress: {
          contactName: newRecvName.trim(),
          mobile: normalizePhoneForRule(newRecvMob),
          houseFlat: newRecvAddr.trim() || 'Receiver Address',
          streetArea: newRecvAddr.trim() || newRecvCity.trim(),
          landmark: '',
          city: newRecvCity.trim(),
          state: newRecvState.trim() || 'India',
          pincode: newRecvPin.trim(),
          instructions: '',
        },
        parcelSummary: {
          parcelType: newParcelType.trim() || 'General Parcel',
          description: `${newParcelType.trim() || 'Parcel'} (${pkg} pkg)`,
          actualWeightKg: wt,
          lengthCm: 25,
          widthCm: 20,
          heightCm: 15,
          volumetricWeightKg: 1.5,
          chargeableWeightKg: wt,
          packageCount: pkg,
          isFragile: newFragile,
          declaredValue: 0,
          photoUrl: '',
        },
        pricing: {
          distanceKm: 0,
          baseShippingPrice: 0,
          weightCharge: totalAmt,
          distanceCharge: 0,
          fragileCharge: 0,
          doorstepPickupCharge: 0,
          freeDoorstepPickup: true,
          subtotal: totalAmt,
          gstPercent: 0,
          gstAmount: 0,
          codCharge: 0,
          totalAmount: totalAmt,
        },
        paymentMethod: newPayMethod,
        paymentStatus: newPayStatus,
        initialStatus: newInitialStatus,
        estimatedDeliveryDate: newEstDate.trim() || '3–5 Days',
        assignedEmployee: exec,
      });

      showToast(`Created new logistics AWB ${created.awbNumber}!`, 'success');
      setShowCreateModal(false);
      setNewSenderName('');
      setNewSenderMob('');
      setNewSenderAddr('');
      setNewSenderCity('');
      setNewSenderPin('');
      setNewRecvName('');
      setNewRecvMob('');
      setNewRecvAddr('');
      setNewRecvCity('');
      setNewRecvPin('');
      void downloadBookingReceipt(created);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Unable to create logistics booking.');
    } finally {
      setCreatingLogistics(false);
    }
  };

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

  // ===========================================================================
  // ADMIN AUTH / VERIFICATION GATE
  // ===========================================================================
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
          Restricted to authorized GramReach Operations Administrators ({BOOTSTRAPPED_ADMIN_EMAIL}).
        </p>

        {user && isAdminEmail && !user.emailVerified ? (
          <div className="mt-5 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-900">
            <p className="font-bold">Email Verification Required for Admin Access</p>
            <p>
              You are signed in as <span className="font-mono font-semibold">{user.email}</span>, but your email is not marked verified yet. Verify your inbox link, then refresh.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={sendingVerify}
                onClick={async () => {
                  setSendingVerify(true);
                  try {
                    await sendEmailVerification(user);
                    showToast(`Verification email sent to ${user.email}.`, 'success');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Unable to send verification email.', 'error');
                  } finally {
                    setSendingVerify(false);
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white"
              >
                <Mail className="h-3.5 w-3.5" />
                {sendingVerify ? 'Sending...' : 'Send Verification Email'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await user.reload();
                  showToast(
                    user.emailVerified ? 'Admin email verified!' : 'Still unverified — check your inbox.',
                    user.emailVerified ? 'success' : 'info'
                  );
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-white px-4 text-xs font-bold text-[#064E3B]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                I&apos;ve Verified · Refresh
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowAuthModal(true)}
            className="mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-6 text-sm font-bold text-white hover:bg-[#022C22]"
          >
            <ShieldCheck className="h-4 w-4" />
            {user ? 'Switch to Admin Account' : 'Sign In as Admin'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Admin Header */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold text-emerald-300">
            GramReach Logistics · Super-Admin Operations Center
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold">
            Full Network Control &amp; Logistics Studio
          </h1>
          <p className="mt-1 text-xs text-emerald-100/85">
            {user.email} · Active Flat Rate: <strong>{formatInr(ratePerKg)}/KG</strong>
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="font-mono text-base font-extrabold tabular-nums">{allBookings.length}</p>
            <p className="text-[10px] text-emerald-200">Orders</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="font-mono text-base font-extrabold tabular-nums">{kpis.active}</p>
            <p className="text-[10px] text-emerald-200">Active</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="font-mono text-base font-extrabold tabular-nums">{merchants.length}</p>
            <p className="text-[10px] text-emerald-200">Merchants</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-2.5">
            <p className="font-mono text-base font-extrabold tabular-nums">{customers.length}</p>
            <p className="text-[10px] text-emerald-200">Customers</p>
          </div>
          <div className="col-span-2 rounded-2xl bg-white/10 p-2.5 sm:col-span-1">
            <p className="font-mono text-sm font-extrabold tabular-nums">{formatInr(kpis.gmv)}</p>
            <p className="text-[10px] text-emerald-200">Freight</p>
          </div>
        </div>
      </section>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'orders' as const, label: `All Shipments (${allBookings.length})`, icon: UserCheck },
          { id: 'merchants' as const, label: `Merchants KYC (${merchants.length})`, icon: Store },
          { id: 'customers' as const, label: `Customers (${customers.length})`, icon: Users },
          { id: 'fleet' as const, label: `Fleet (${employees.length}) & Hubs (${branches.length})`, icon: Building2 },
          { id: 'pricing' as const, label: `Rate (${formatInr(ratePerKg)}/KG)`, icon: IndianRupee },
          { id: 'support' as const, label: `Tickets (${tickets.length})`, icon: LifeBuoy },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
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

      {/* =================================================================== */}
      {/* TAB 1: ALL SHIPMENTS (FULL CHECK + EDIT + CREATE NEW LOGISTICS)     */}
      {/* =================================================================== */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4">
            <div className="flex min-w-[200px] flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3">
              <Search className="h-4 w-4 text-[#6C8277]" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search AWB, Booking ID, city, hub, or customer..."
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
            <button
              type="button"
              onClick={() => {
                setCreateErr(null);
                setShowCreateModal(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D]"
            >
              <Plus className="h-4 w-4" />
              Create New Logistics
            </button>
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
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#064E3B]">{b.awbNumber}</span>
                        <span className="rounded-md bg-[#EEF3F0] px-2 py-0.5 text-[10px] font-bold uppercase text-[#33463D]">
                          {b.sourceApp === 'merchant_app'
                            ? 'Merchant'
                            : b.sourceApp === 'admin_panel'
                              ? 'Admin Created'
                              : 'Customer'}
                        </span>
                        <StatusIndicator status={b.status} />
                      </div>
                      <p className="text-sm font-bold text-[#0F1F18]">
                        {b.pickupAddress.contactName} ({b.pickupAddress.city} – {b.pickupAddress.pincode}) →{' '}
                        {b.deliveryAddress.contactName} ({b.deliveryAddress.city} – {b.deliveryAddress.pincode})
                      </p>
                      <p className="text-xs text-[#52685D] tabular-nums">
                        {formatWeightKg(b.parcelSummary.actualWeightKg)} KG · {formatInr(b.pricing.totalAmount)} (
                        {b.paymentMethod.toUpperCase()} · {b.paymentStatus.replace('_', ' ').toUpperCase()}) ·{' '}
                        {b.assignedEmployeeName ? `Exec: ${b.assignedEmployeeName}` : 'Unassigned'}
                      </p>
                      {b.lastHubLocation && (
                        <p className="inline-flex items-center gap-1 rounded-lg bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#064E3B]">
                          <MapPin className="h-3 w-3 text-[#16A34A]" />
                          Hub Scan: {b.lastHubLocation}
                          {b.lastScannedMerchantName ? ` (${b.lastScannedMerchantName})` : ''}
                        </p>
                      )}
                    </div>

                    {/* Controls: Edit All + Receipt + Assign Executive + Stage Selector */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditShipmentModal(b)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#064E3B] bg-white px-3 text-xs font-bold text-[#064E3B] hover:bg-[#ECFDF5]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit All
                      </button>

                      <button
                        type="button"
                        onClick={() => void downloadBookingReceipt(b)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Receipt
                      </button>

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
                        onChange={(val) => handleAdminStatusChange(b, val as ShipmentStatus)}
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

      {/* =================================================================== */}
      {/* TAB 2: MERCHANTS KYC DIRECTORY (NAME, PIN, TOWN, CITY, AADHAAR, EMAIL) */}
      {/* =================================================================== */}
      {tab === 'merchants' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4">
            <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3">
              <Search className="h-4 w-4 text-[#6C8277]" />
              <input
                value={merchantSearch}
                onChange={(e) => setMerchantSearch(e.target.value)}
                placeholder="Search merchant name, email, Aadhaar number, town, city, or PIN..."
                className="w-full bg-transparent px-2.5 py-2 text-xs outline-none"
              />
            </div>
            <p className="text-xs font-semibold text-[#52685D]">
              {filteredMerchants.length} Registered Merchant{filteredMerchants.length === 1 ? '' : 's'}
            </p>
          </div>

          {filteredMerchants.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center text-xs text-[#52685D]">
              No merchants registered yet. Merchants register directly in the Merchant App with their KYC details.
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {filteredMerchants.map((m) => (
                <div
                  key={m.uid}
                  className="flex flex-col justify-between gap-4 rounded-3xl border border-[#E2EAE5] bg-white p-5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                          <Store className="h-4 w-4" />
                        </span>
                        <div>
                          <h3 className="font-display text-base font-bold text-[#0F1F18]">
                            {m.fullName}
                          </h3>
                          <p className="text-xs text-[#52685D]">{m.email}</p>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <span
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            m.isActive ? 'bg-[#ECFDF5] text-[#15803D]' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {m.isActive ? 'Active' : 'Paused'}
                        </span>
                        <span
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            m.isApproved ? 'bg-[#064E3B] text-white' : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {m.isApproved ? 'KYC Approved' : 'Pending'}
                        </span>
                      </div>
                    </div>

                    <div className="grid gap-2 rounded-2xl bg-[#F7F9F8] p-3.5 text-xs sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-semibold text-[#52685D]">Town &amp; City</p>
                        <p className="font-bold text-[#0F1F18]">
                          {m.town}, {m.city}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-[#52685D]">PIN Code</p>
                        <p className="font-mono font-bold text-[#064E3B]">{m.pincode}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-[#52685D]">Aadhaar Card Number</p>
                        <p className="flex items-center gap-1 font-mono font-bold text-[#0F1F18]">
                          <CreditCard className="h-3.5 w-3.5 text-[#16A34A]" />
                          {formatAadhaarGrouped(m.aadhaarNumber)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-[#52685D]">Mobile / UID</p>
                        <p className="font-mono font-semibold text-[#33463D]">
                          {m.mobile || 'Not provided'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF3F0] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMerchant(m);
                        setConfirmDeleteMerchantUid(null);
                        setMName(m.fullName);
                        setMPin(m.pincode);
                        setMTown(m.town);
                        setMCity(m.city);
                        setMAadhaar(m.aadhaarNumber);
                        setMEmail(m.email);
                        setMMobile((m.mobile || '').replace(/^\+?91/, ''));
                        setMActive(m.isActive);
                        setMApproved(m.isApproved);
                      }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-3.5 text-xs font-bold text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit Merchant KYC
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void adminUpdateMerchant(m.uid, {
                          fullName: m.fullName,
                          pincode: m.pincode,
                          town: m.town,
                          city: m.city,
                          aadhaarNumber: m.aadhaarNumber,
                          email: m.email,
                          mobile: m.mobile,
                          isActive: !m.isActive,
                          isApproved: m.isApproved,
                        }).then(() =>
                          showToast(
                            `${m.fullName} ${!m.isActive ? 'activated' : 'paused'}.`,
                            'info'
                          )
                        )
                      }
                      className="inline-flex min-h-[38px] items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 text-xs font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                    >
                      {m.isActive ? 'Pause Hub' : 'Activate Hub'}
                    </button>

                    {confirmDeleteMerchantUid === m.uid ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void adminDeleteMerchant(m.uid).then(() => {
                              setConfirmDeleteMerchantUid(null);
                              showToast(`Removed merchant ${m.fullName}.`, 'info');
                            })
                          }
                          className="min-h-[38px] rounded-xl bg-red-600 px-3 text-xs font-bold text-white"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMerchantUid(null)}
                          className="min-h-[38px] rounded-xl border border-[#D4E0D9] px-2.5 text-xs font-semibold"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMerchantUid(m.uid)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: CUSTOMERS DIRECTORY (CHECK & EDIT)                           */}
      {/* =================================================================== */}
      {tab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4">
            <div className="flex flex-1 items-center rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3">
              <Search className="h-4 w-4 text-[#6C8277]" />
              <input
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer name, email, phone, or UID..."
                className="w-full bg-transparent px-2.5 py-2 text-xs outline-none"
              />
            </div>
            <p className="text-xs font-semibold text-[#52685D]">
              {filteredCustomers.length} Customer Account{filteredCustomers.length === 1 ? '' : 's'}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCustomers.map((c) => {
              const orderCount = allBookings.filter((b) => b.customerId === c.uid).length;
              return (
                <div
                  key={c.uid}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#E2EAE5] bg-white p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-bold text-[#0F1F18]">{c.fullName}</p>
                        <p className="text-xs text-[#52685D]">{c.email || 'No email'}</p>
                      </div>
                      <span className="rounded-lg bg-[#ECFDF5] px-2 py-0.5 font-mono text-[11px] font-bold text-[#064E3B]">
                        {orderCount} Orders
                      </span>
                    </div>
                    <p className="mt-2 font-mono text-xs text-[#064E3B]">
                      {c.mobile || 'Mobile not added'}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-[#7A9085]">
                      UID: {c.uid}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomer(c);
                      setCName(c.fullName);
                      setCMobile((c.mobile || '').replace(/^\+?91/, ''));
                      setCEmail(c.email || '');
                      setCNotif(c.notificationsEnabled !== false);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] text-xs font-bold text-[#064E3B] hover:bg-[#ECFDF5]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit Customer
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: FLEET EXECUTIVES & BRANCH HUBS (ADD / EDIT / DELETE)         */}
      {/* =================================================================== */}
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
                  {savingEmp ? 'Saving...' : 'Add / Update Executive'}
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
                <div key={emp.uid} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#0F1F18]">{emp.fullName}</p>
                    <p className="font-mono text-[11px] text-[#52685D]">
                      {emp.phone} · {emp.branchId} {emp.vehicleNumber ? `· ${emp.vehicleNumber}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEmpUid(emp.uid);
                        setEmpName(emp.fullName);
                        setEmpPhone(emp.phone);
                        setEmpBranch(emp.branchId);
                        setEmpVehicle(emp.vehicleNumber || '');
                      }}
                      className="rounded-lg border border-[#D4E0D9] px-2 py-1 text-[11px] font-semibold text-[#064E3B]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminSaveEmployee({ ...emp, isActive: !emp.isActive }).then(() =>
                          showToast(`${emp.fullName} set ${!emp.isActive ? 'Active' : 'Inactive'}.`, 'info')
                        )
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        emp.isActive ? 'bg-[#ECFDF5] text-[#15803D]' : 'bg-[#EEF3F0] text-[#52685D]'
                      }`}
                    >
                      {emp.isActive ? 'Active' : 'Inactive'}
                    </button>
                    {confirmDeleteEmpUid === emp.uid ? (
                      <button
                        type="button"
                        onClick={() =>
                          void adminDeleteEmployee(emp.uid).then(() => {
                            setConfirmDeleteEmpUid(null);
                            showToast(`Deleted executive ${emp.fullName}.`, 'info');
                          })
                        }
                        className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-bold text-white"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEmpUid(emp.uid)}
                        aria-label="Delete executive"
                        className="rounded-lg p-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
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
                <div key={br.branchCode} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-[#0F1F18]">
                      {br.name} <span className="font-mono text-[#064E3B]">({br.branchCode})</span>
                    </p>
                    <p className="text-[11px] text-[#52685D]">
                      {br.city}, {br.state} – {br.pincode}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setBrCode(br.branchCode);
                        setBrName(br.name);
                        setBrCity(br.city);
                        setBrState(br.state);
                        setBrPin(br.pincode);
                      }}
                      className="rounded-lg border border-[#D4E0D9] px-2 py-1 text-[11px] font-semibold text-[#064E3B]"
                    >
                      Edit
                    </button>
                    {confirmDeleteBrCode === br.branchCode ? (
                      <button
                        type="button"
                        onClick={() =>
                          void adminDeleteBranch(br.branchCode).then(() => {
                            setConfirmDeleteBrCode(null);
                            showToast(`Deleted branch ${br.branchCode}.`, 'info');
                          })
                        }
                        className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-bold text-white"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBrCode(br.branchCode)}
                        aria-label="Delete branch"
                        className="rounded-lg p-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5: LIVE SHIPPING RATE & SUPPORT CONFIG                          */}
      {/* =================================================================== */}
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
                Changes save directly to Firestore (<code className="font-mono">app_config/public</code>) and sync across all apps.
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
                Example at current input: 5 KG = {formatInr((Number(rateInput) || 0) * 5)}.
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

      {/* =================================================================== */}
      {/* TAB 6: SUPPORT TICKETS                                              */}
      {/* =================================================================== */}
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

                <div className="flex items-center gap-2">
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

                  {confirmDeleteTicketId === t.id ? (
                    <button
                      type="button"
                      onClick={() =>
                        void adminDeleteSupportTicket(t.id).then(() => {
                          setConfirmDeleteTicketId(null);
                          showToast('Support ticket deleted.', 'info');
                        })
                      }
                      className="min-h-[38px] rounded-xl bg-red-600 px-3 text-xs font-bold text-white"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTicketId(t.id)}
                      aria-label="Delete support ticket"
                      className="inline-flex min-h-[38px] items-center rounded-xl border border-red-200 bg-red-50 px-2.5 text-red-600 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: CREATE NEW LOGISTICS SHIPMENT (ADMIN)                        */}
      {/* =================================================================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <div className="flex items-center gap-2">
                <PackagePlus className="h-5 w-5 text-[#16A34A]" />
                <h2 className="font-display text-lg font-extrabold text-[#0F1F18]">
                  Create New Logistics Shipment
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createErr && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{createErr}</span>
              </div>
            )}

            <form onSubmit={handleCreateNewLogistics} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-[#23382E]">
                  Link to Customer Account (Optional)
                </label>
                <CustomSelect
                  title="Select Customer Account"
                  value={newCustomerUid || user.uid}
                  onChange={setNewCustomerUid}
                  options={[
                    { value: user.uid, label: `Admin / Walk-in Shipment (${user.email})` },
                    ...customers.map((c) => ({
                      value: c.uid,
                      label: `${c.fullName} (${c.email || c.mobile})`,
                    })),
                  ]}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-xs font-semibold text-[#0F1F18]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2.5 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5">
                  <p className="font-bold uppercase tracking-wider text-[#064E3B]">Sender / Origin</p>
                  <input
                    required
                    value={newSenderName}
                    onChange={(e) => setNewSenderName(e.target.value)}
                    placeholder="Sender Name *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={newSenderMob}
                    onChange={(e) => setNewSenderMob(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="Sender 10-digit Mobile *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 font-mono outline-none"
                  />
                  <input
                    required
                    value={newSenderAddr}
                    onChange={(e) => setNewSenderAddr(e.target.value)}
                    placeholder="Address / Street *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required
                      value={newSenderCity}
                      onChange={(e) => setNewSenderCity(e.target.value)}
                      placeholder="City *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      value={newSenderState}
                      onChange={(e) => setNewSenderState(e.target.value)}
                      placeholder="State *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      maxLength={6}
                      value={newSenderPin}
                      onChange={(e) => setNewSenderPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="PIN *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5">
                  <p className="font-bold uppercase tracking-wider text-[#064E3B]">Receiver / Destination</p>
                  <input
                    required
                    value={newRecvName}
                    onChange={(e) => setNewRecvName(e.target.value)}
                    placeholder="Receiver Name *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={newRecvMob}
                    onChange={(e) => setNewRecvMob(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="Receiver 10-digit Mobile *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 font-mono outline-none"
                  />
                  <input
                    required
                    value={newRecvAddr}
                    onChange={(e) => setNewRecvAddr(e.target.value)}
                    placeholder="Delivery Address / Street *"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required
                      value={newRecvCity}
                      onChange={(e) => setNewRecvCity(e.target.value)}
                      placeholder="City *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      value={newRecvState}
                      onChange={(e) => setNewRecvState(e.target.value)}
                      placeholder="State *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      maxLength={6}
                      value={newRecvPin}
                      onChange={(e) => setNewRecvPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="PIN *"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 font-mono outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block font-semibold">Parcel Type</label>
                  <input
                    value={newParcelType}
                    onChange={(e) => setNewParcelType(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Weight (KG)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={newWeightKg}
                    onChange={(e) => setNewWeightKg(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Packages</label>
                  <input
                    type="number"
                    min="1"
                    value={newPkgCount}
                    onChange={(e) => setNewPkgCount(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Freight Total (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={newFreightTotal}
                    onChange={(e) => {
                      setNewFreightCustom(true);
                      setNewFreightTotal(e.target.value);
                    }}
                    className="w-full rounded-xl border border-[#16A34A] bg-[#ECFDF5] px-3 py-2 font-mono font-bold text-[#064E3B] outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold">Payment Mode</label>
                  <CustomSelect
                    title="Payment Method"
                    value={newPayMethod}
                    onChange={(v) => setNewPayMethod(v as PaymentMethod)}
                    options={PAYMENT_METHOD_OPTIONS}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Payment Status</label>
                  <CustomSelect
                    title="Payment Status"
                    value={newPayStatus}
                    onChange={(v) => setNewPayStatus(v as PaymentStatus)}
                    options={PAYMENT_STATUS_OPTIONS}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Initial Stage</label>
                  <CustomSelect
                    title="Initial Shipment Status"
                    value={newInitialStatus}
                    onChange={(v) => setNewInitialStatus(v as ShipmentStatus)}
                    options={SHIPMENT_STAGES.map((s) => ({ value: s.key, label: s.label }))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Assign Delivery Executive (Optional)</label>
                  <CustomSelect
                    title="Assign Executive"
                    value={newExecUid}
                    onChange={setNewExecUid}
                    options={[
                      { value: '', label: 'Leave Unassigned' },
                      ...activeEmployees.map((emp) => ({
                        value: emp.uid,
                        label: `${emp.fullName} (${emp.branchId})`,
                      })),
                    ]}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Est. Delivery Window</label>
                  <input
                    value={newEstDate}
                    onChange={(e) => setNewEstDate(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-semibold text-[#23382E]">
                <input
                  type="checkbox"
                  checked={newFragile}
                  onChange={(e) => setNewFragile(e.target.checked)}
                />
                Mark parcel as Fragile Handling
              </label>

              <button
                type="submit"
                disabled={creatingLogistics}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] text-sm font-bold text-white hover:bg-[#15803D] disabled:opacity-60"
              >
                {creatingLogistics ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                <span>Create Logistics Shipment &amp; Download Dual-QR Receipt</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: FULL EDIT SHIPMENT (ADMIN)                                   */}
      {/* =================================================================== */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#16A34A]">
                  AWB {editingBooking.awbNumber} · {editingBooking.bookingId}
                </p>
                <h2 className="font-display text-lg font-extrabold text-[#0F1F18]">
                  Edit Complete Shipment Details
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedBooking} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5">
                  <p className="font-bold uppercase tracking-wider text-[#064E3B]">Sender / Pickup</p>
                  <input
                    required
                    value={editSenderName}
                    onChange={(e) => setEditSenderName(e.target.value)}
                    placeholder="Sender Name"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={editSenderMob}
                    onChange={(e) => setEditSenderMob(e.target.value)}
                    placeholder="Sender Mobile"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 font-mono outline-none"
                  />
                  <input
                    required
                    value={editSenderHouse}
                    onChange={(e) => setEditSenderHouse(e.target.value)}
                    placeholder="House / Building"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={editSenderStreet}
                    onChange={(e) => setEditSenderStreet(e.target.value)}
                    placeholder="Street / Area"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required
                      value={editSenderCity}
                      onChange={(e) => setEditSenderCity(e.target.value)}
                      placeholder="City"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      value={editSenderState}
                      onChange={(e) => setEditSenderState(e.target.value)}
                      placeholder="State"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      maxLength={6}
                      value={editSenderPin}
                      onChange={(e) => setEditSenderPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="PIN"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border border-[#EEF3F0] bg-[#F7F9F8] p-3.5">
                  <p className="font-bold uppercase tracking-wider text-[#064E3B]">Receiver / Delivery</p>
                  <input
                    required
                    value={editRecvName}
                    onChange={(e) => setEditRecvName(e.target.value)}
                    placeholder="Receiver Name"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={editRecvMob}
                    onChange={(e) => setEditRecvMob(e.target.value)}
                    placeholder="Receiver Mobile"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 font-mono outline-none"
                  />
                  <input
                    required
                    value={editRecvHouse}
                    onChange={(e) => setEditRecvHouse(e.target.value)}
                    placeholder="House / Building"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <input
                    required
                    value={editRecvStreet}
                    onChange={(e) => setEditRecvStreet(e.target.value)}
                    placeholder="Street / Area"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-white px-3 py-2 outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      required
                      value={editRecvCity}
                      onChange={(e) => setEditRecvCity(e.target.value)}
                      placeholder="City"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      value={editRecvState}
                      onChange={(e) => setEditRecvState(e.target.value)}
                      placeholder="State"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 outline-none"
                    />
                    <input
                      required
                      maxLength={6}
                      value={editRecvPin}
                      onChange={(e) => setEditRecvPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="PIN"
                      className="rounded-xl border border-[#D4E0D9] bg-white px-2.5 py-2 font-mono outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block font-semibold">Parcel Type</label>
                  <input
                    value={editParcelType}
                    onChange={(e) => setEditParcelType(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Weight (KG)</label>
                  <input
                    type="number"
                    step="any"
                    min="0.1"
                    value={editWeightKg}
                    onChange={(e) => setEditWeightKg(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Packages</label>
                  <input
                    type="number"
                    min="1"
                    value={editPkgCount}
                    onChange={(e) => setEditPkgCount(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Total Freight (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={editTotalAmt}
                    onChange={(e) => setEditTotalAmt(e.target.value)}
                    className="w-full rounded-xl border border-[#16A34A] bg-[#ECFDF5] px-3 py-2 font-mono font-bold text-[#064E3B] outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold">Shipment Status</label>
                  <CustomSelect
                    title="Shipment Status"
                    value={editStatus}
                    onChange={(v) => setEditStatus(v as ShipmentStatus)}
                    options={[
                      ...SHIPMENT_STAGES.map((s) => ({ value: s.key, label: s.label })),
                      { value: 'cancelled', label: 'Cancelled' },
                    ]}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Payment Method</label>
                  <CustomSelect
                    title="Payment Method"
                    value={editPayMethod}
                    onChange={(v) => setEditPayMethod(v as PaymentMethod)}
                    options={PAYMENT_METHOD_OPTIONS}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Payment Status</label>
                  <CustomSelect
                    title="Payment Status"
                    value={editPayStatus}
                    onChange={(v) => setEditPayStatus(v as PaymentStatus)}
                    options={PAYMENT_STATUS_OPTIONS}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Service Name</label>
                  <input
                    value={editServiceName}
                    onChange={(e) => setEditServiceName(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Est. Delivery Date</label>
                  <input
                    value={editEstDate}
                    onChange={(e) => setEditEstDate(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Assigned Executive</label>
                  <CustomSelect
                    title="Assigned Executive"
                    value={editExecUid}
                    onChange={setEditExecUid}
                    options={[
                      { value: '', label: 'Unassigned' },
                      ...employees.map((emp) => ({
                        value: emp.uid,
                        label: `${emp.fullName} (${emp.branchId})`,
                      })),
                    ]}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Latest Hub Scan Location</label>
                  <input
                    value={editHubLocation}
                    onChange={(e) => setEditHubLocation(e.target.value)}
                    placeholder="e.g. Mauranipur, Jhansi (284205)"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Admin Update Note (Notifies Customer)</label>
                  <input
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Optional tracking update note"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Cancellation Reason (if cancelled)</label>
                  <input
                    value={editCancelReason}
                    onChange={(e) => setEditCancelReason(e.target.value)}
                    placeholder="Optional reason"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 font-semibold text-[#23382E]">
                <input
                  type="checkbox"
                  checked={editFragile}
                  onChange={(e) => setEditFragile(e.target.checked)}
                />
                Fragile Handling Required
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF3F0] pt-3">
                {confirmDeleteBookingId === editingBooking.bookingId ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminDeleteBooking(editingBooking.bookingId);
                        setConfirmDeleteBookingId(null);
                        setEditingBooking(null);
                        showToast(`Deleted shipment ${editingBooking.awbNumber}.`, 'info');
                      }}
                      className="min-h-[42px] rounded-xl bg-red-600 px-4 text-xs font-bold text-white"
                    >
                      Confirm Permanent Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteBookingId(null)}
                      className="min-h-[42px] rounded-xl border border-[#D4E0D9] px-3 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteBookingId(editingBooking.bookingId)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Shipment
                  </button>
                )}

                <button
                  type="submit"
                  disabled={savingEditBooking}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#064E3B] px-6 text-xs font-bold text-white hover:bg-[#022C22] disabled:opacity-60"
                >
                  {savingEditBooking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save All Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: EDIT MERCHANT KYC (ADMIN)                                    */}
      {/* =================================================================== */}
      {editingMerchant && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <h2 className="font-display text-lg font-extrabold text-[#0F1F18]">
                Edit Merchant KYC
              </h2>
              <button
                type="button"
                onClick={() => setEditingMerchant(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!/^[1-9]\d{5}$/.test(mPin) || !/^\d{12}$/.test(mAadhaar)) {
                  showToast('Enter valid 6-digit PIN Code and 12-digit Aadhaar Number.', 'error');
                  return;
                }
                setSavingMerchant(true);
                try {
                  await adminUpdateMerchant(editingMerchant.uid, {
                    fullName: mName,
                    pincode: mPin,
                    town: mTown,
                    city: mCity,
                    aadhaarNumber: mAadhaar,
                    email: mEmail,
                    mobile: mMobile ? normalizePhoneForRule(mMobile) : '',
                    isActive: mActive,
                    isApproved: mApproved,
                  });
                  showToast('Merchant KYC updated!', 'success');
                  setEditingMerchant(null);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Unable to update merchant.', 'error');
                } finally {
                  setSavingMerchant(false);
                }
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block font-semibold">Merchant Name *</label>
                <input
                  required
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">PIN Code *</label>
                  <input
                    required
                    maxLength={6}
                    value={mPin}
                    onChange={(e) => setMPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Town *</label>
                  <input
                    required
                    value={mTown}
                    onChange={(e) => setMTown(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">City *</label>
                  <input
                    required
                    value={mCity}
                    onChange={(e) => setMCity(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Mobile</label>
                  <input
                    maxLength={10}
                    value={mMobile}
                    onChange={(e) => setMMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Aadhaar Card Number (12 Digits) *</label>
                <input
                  required
                  maxLength={12}
                  value={mAadhaar}
                  onChange={(e) => setMAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Email *</label>
                <input
                  type="email"
                  required
                  value={mEmail}
                  onChange={(e) => setMEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={mActive}
                    onChange={(e) => setMActive(e.target.checked)}
                  />
                  Hub Active (Can scan QR codes)
                </label>
                <label className="flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={mApproved}
                    onChange={(e) => setMApproved(e.target.checked)}
                  />
                  KYC Approved
                </label>
              </div>
              <button
                type="submit"
                disabled={savingMerchant}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] text-sm font-bold text-white hover:bg-[#022C22] disabled:opacity-60"
              >
                {savingMerchant ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Merchant KYC
              </button>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: EDIT CUSTOMER PROFILE (ADMIN)                                */}
      {/* =================================================================== */}
      {editingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EEF3F0] pb-3">
              <h2 className="font-display text-lg font-extrabold text-[#0F1F18]">
                Edit Customer Profile
              </h2>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#4A6156] hover:bg-[#EEF3F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingCustomer(true);
                try {
                  await adminUpdateCustomerProfile(editingCustomer.uid, {
                    fullName: cName,
                    mobile: cMobile ? normalizePhoneForRule(cMobile) : '',
                    email: cEmail,
                    notificationsEnabled: cNotif,
                  });
                  showToast('Customer profile updated!', 'success');
                  setEditingCustomer(null);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Unable to update customer.', 'error');
                } finally {
                  setSavingCustomer(false);
                }
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block font-semibold">Full Name *</label>
                <input
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Mobile Number</label>
                <input
                  maxLength={10}
                  value={cMobile}
                  onChange={(e) => setCMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Email</label>
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm outline-none"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={cNotif}
                  onChange={(e) => setCNotif(e.target.checked)}
                />
                Notifications Enabled
              </label>
              <button
                type="submit"
                disabled={savingCustomer}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#064E3B] text-sm font-bold text-white"
              >
                {savingCustomer ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Customer
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
