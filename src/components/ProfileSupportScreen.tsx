import React, { useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Headphones,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Send,
  Shield,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  createSupportTicket,
  deleteCustomerAddress,
  saveCustomerAddress,
  upsertCustomerProfile,
} from '../lib/firestoreService';
import { CustomSelect } from './CustomSelect';
import type { SavedAddress, SupportTicketRecord } from '../types/logistics';

type ProfileSection = 'overview' | 'addresses' | 'payments' | 'support' | 'legal';

export function ProfileSupportScreen({ onReplayOnboarding }: { onReplayOnboarding: () => void }) {
  const {
    user,
    profile,
    addresses,
    bookings,
    payments,
    supportTickets,
    publicConfig,
    refreshProfile,
    logout,
    setShowAuthModal,
    setShowNotificationsDrawer,
    setActiveTab,
    showToast,
  } = useApp();

  const [section, setSection] = useState<ProfileSection>('overview');

  // Edit profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [mobile, setMobile] = useState((profile?.mobile || '').replace(/^\+?91/, ''));
  const [email, setEmail] = useState(profile?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Add address state
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addrForm, setAddrForm] = useState({
    addressType: 'pickup' as SavedAddress['addressType'],
    label: 'Home',
    contactName: profile?.fullName || '',
    mobile: (profile?.mobile || '').replace(/^\+?91/, ''),
    houseFlat: '',
    streetArea: '',
    landmark: '',
    city: '',
    state: '',
    pincode: '',
    isDefault: false,
  });

  // Support ticket state
  const [ticketCategory, setTicketCategory] =
    useState<SupportTicketRecord['category']>('shipment_complaint');
  const [ticketAwb, setTicketAwb] = useState('');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const supportInfo = publicConfig?.support;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const digits = mobile.replace(/\D/g, '').slice(-10);
    if (fullName.trim().length < 2) {
      showToast('Name must be at least 2 characters.', 'error');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(digits)) {
      showToast('Please enter a valid 10-digit Indian mobile number.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await upsertCustomerProfile(user.uid, {
        fullName: fullName.trim(),
        mobile: `+91${digits}`,
        email: email.trim(),
        photoUrl: profile?.photoUrl || user.photoURL || '',
      });
      await refreshProfile();
      setEditingProfile(false);
      showToast('Profile updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const digits = addrForm.mobile.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      showToast('Please enter a valid 10-digit mobile number.', 'error');
      return;
    }
    if (!/^[1-9]\d{5}$/.test(addrForm.pincode.trim())) {
      showToast('Please enter a valid 6-digit Indian PIN code.', 'error');
      return;
    }
    try {
      await saveCustomerAddress(user.uid, {
        addressType: addrForm.addressType,
        label: addrForm.label.trim() || 'Home',
        contactName: addrForm.contactName.trim(),
        mobile: `+91${digits}`,
        houseFlat: addrForm.houseFlat.trim(),
        streetArea: addrForm.streetArea.trim(),
        landmark: addrForm.landmark.trim(),
        city: addrForm.city.trim(),
        state: addrForm.state.trim(),
        pincode: addrForm.pincode.trim(),
        instructions: '',
        lat: null,
        lng: null,
        isDefault: addrForm.isDefault,
      });
      setShowAddAddress(false);
      setAddrForm({
        ...addrForm,
        houseFlat: '',
        streetArea: '',
        landmark: '',
        city: '',
        state: '',
        pincode: '',
      });
      showToast('Address saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save address.', 'error');
    }
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (ticketSubject.trim().length < 3 || ticketDesc.trim().length < 10) {
      showToast('Please provide a subject and detailed description (10+ characters).', 'error');
      return;
    }
    setSubmittingTicket(true);
    try {
      const matched = bookings.find(
        (b) => b.awbNumber.toUpperCase() === ticketAwb.trim().toUpperCase()
      );
      await createSupportTicket(user.uid, {
        category: ticketCategory,
        subject: ticketSubject.trim(),
        description: ticketDesc.trim(),
        bookingId: matched?.bookingId || '',
        awbNumber: ticketAwb.trim().toUpperCase(),
        contactPhone: profile?.mobile || '',
      });
      setTicketSubject('');
      setTicketDesc('');
      setTicketAwb('');
      showToast('Support ticket submitted. Our care team will reach out shortly.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit support ticket.', 'error');
    } finally {
      setSubmittingTicket(false);
    }
  };

  const initials = (profile?.fullName || user?.displayName || 'GR')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6 pb-10">
      {/* Profile Header Card */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl bg-[#064E3B] p-6 text-white sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {profile?.photoUrl ? (
            <img
              src={profile.photoUrl}
              alt={profile.fullName}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-2xl object-cover ring-2 ring-white/25"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#16A34A] font-display text-lg font-extrabold text-white">
              {initials}
            </div>
          )}
          <div>
            <h1 className="font-display text-xl font-extrabold">
              {user ? profile?.fullName || user.displayName || 'GramReach Customer' : 'Guest Customer'}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-emerald-100/90">
              {user
                ? `${profile?.mobile || 'Add mobile number'}${profile?.email ? ` · ${profile.email}` : ''}`
                : 'Sign in to manage addresses, bookings & support tickets'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setFullName(profile?.fullName || '');
                  setMobile((profile?.mobile || '').replace(/^\+?91/, ''));
                  setEmail(profile?.email || '');
                  setSection('overview');
                  setEditingProfile(true);
                }}
                className="min-h-[42px] rounded-xl bg-white/15 px-4 text-xs font-semibold text-white hover:bg-white/25"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-[#064E3B] hover:bg-emerald-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="min-h-[44px] rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
            >
              Sign In / Register
            </button>
          )}
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl bg-[#EEF3F0] p-1.5 no-scrollbar">
        {[
          { key: 'overview', label: 'Account', icon: User },
          { key: 'addresses', label: `Saved Addresses (${addresses.length})`, icon: MapPin },
          { key: 'payments', label: `Payments (${payments.length})`, icon: CreditCard },
          { key: 'support', label: 'Help & Support', icon: Headphones },
          { key: 'legal', label: 'Privacy & Terms', icon: Shield },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSection(tab.key as ProfileSection)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-white text-[#064E3B] shadow-sm'
                  : 'text-[#4A6156] hover:text-[#0F1F18]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* OVERVIEW & PROFILE EDIT                                             */}
      {/* =================================================================== */}
      {section === 'overview' && (
        <div className="space-y-5">
          {editingProfile && user && (
            <form
              onSubmit={handleSaveProfile}
              className="space-y-4 rounded-3xl border border-[#16A34A] bg-white p-5 sm:p-6"
            >
              <h2 className="font-display text-base font-bold text-[#0F1F18]">
                Update Customer Profile
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Full Name *</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Mobile (+91) *</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 font-mono text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Email (Optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm outline-none focus:border-[#16A34A] focus:bg-white"
                  />
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[42px] rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="min-h-[42px] rounded-xl bg-[#EEF3F0] px-4 text-xs font-semibold text-[#4A6156]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-[#EEF3F0] overflow-hidden rounded-3xl border border-[#E2EAE5] bg-white">
            {[
              {
                title: 'Saved Pickup & Delivery Addresses',
                subtitle: `${addresses.length} saved address${addresses.length === 1 ? '' : 'es'}`,
                icon: MapPin,
                onClick: () => setSection('addresses'),
              },
              {
                title: 'My Bookings',
                subtitle: `${bookings.length} shipment${bookings.length === 1 ? '' : 's'}`,
                icon: FileText,
                onClick: () => setActiveTab('bookings'),
              },
              {
                title: 'Payment History',
                subtitle: `${payments.length} recorded transaction${payments.length === 1 ? '' : 's'}`,
                icon: CreditCard,
                onClick: () => setSection('payments'),
              },
              {
                title: 'Notifications',
                subtitle: 'View booking, pickup & delivery updates',
                icon: Bell,
                onClick: () => setShowNotificationsDrawer(true),
              },
              {
                title: 'Help & Customer Support',
                subtitle: 'Call care, WhatsApp, FAQs & raise complaints',
                icon: Headphones,
                onClick: () => setSection('support'),
              },
              {
                title: 'Privacy Policy & Terms',
                subtitle: 'Customer data protection & service terms',
                icon: Shield,
                onClick: () => setSection('legal'),
              },
              {
                title: 'Replay App Onboarding Tour',
                subtitle: 'View GramReach Logistics highlights',
                icon: Sparkles,
                onClick: onReplayOnboarding,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.onClick}
                  className="flex min-h-[64px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F7F9F8]"
                >
                  <div className="flex items-center gap-3.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#064E3B]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#0F1F18]">{item.title}</p>
                      <p className="text-xs text-[#52685D]">{item.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#6C8277]">→</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* SAVED PICKUP & DELIVERY ADDRESSES                                   */}
      {/* =================================================================== */}
      {section === 'addresses' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">Saved Addresses</h2>
            {user && (
              <button
                type="button"
                onClick={() => setShowAddAddress((v) => !v)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-bold text-white hover:bg-[#15803D]"
              >
                <Plus className="h-4 w-4" />
                Add Address
              </button>
            )}
          </div>

          {showAddAddress && user && (
            <form
              onSubmit={handleCreateAddress}
              className="space-y-4 rounded-3xl border border-[#16A34A] bg-white p-5"
            >
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Address Type</label>
                  <CustomSelect
                    title="Select Address Type"
                    value={addrForm.addressType}
                    onChange={(val) =>
                      setAddrForm({
                        ...addrForm,
                        addressType: val as SavedAddress['addressType'],
                      })
                    }
                    options={[
                      { value: 'pickup', label: 'Pickup Address' },
                      { value: 'delivery', label: 'Delivery Address' },
                      { value: 'both', label: 'Both Pickup & Delivery' },
                    ]}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm text-[#0F1F18] hover:border-[#16A34A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Label *</label>
                  <input
                    type="text"
                    value={addrForm.label}
                    onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                    placeholder="Home, Office, Parents"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Contact Name *</label>
                  <input
                    type="text"
                    value={addrForm.contactName}
                    onChange={(e) => setAddrForm({ ...addrForm, contactName: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">10-Digit Mobile *</label>
                  <input
                    type="tel"
                    maxLength={10}
                    value={addrForm.mobile}
                    onChange={(e) =>
                      setAddrForm({ ...addrForm, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })
                    }
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">House / Flat *</label>
                  <input
                    type="text"
                    value={addrForm.houseFlat}
                    onChange={(e) => setAddrForm({ ...addrForm, houseFlat: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Street / Area *</label>
                  <input
                    type="text"
                    value={addrForm.streetArea}
                    onChange={(e) => setAddrForm({ ...addrForm, streetArea: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">City *</label>
                  <input
                    type="text"
                    value={addrForm.city}
                    onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">State *</label>
                  <input
                    type="text"
                    value={addrForm.state}
                    onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">PIN Code *</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={addrForm.pincode}
                    onChange={(e) =>
                      setAddrForm({ ...addrForm, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                    }
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Landmark</label>
                  <input
                    type="text"
                    value={addrForm.landmark}
                    onChange={(e) => setAddrForm({ ...addrForm, landmark: e.target.value })}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#16A34A] px-5 text-xs font-bold text-white hover:bg-[#15803D]"
                >
                  Save Address
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddAddress(false)}
                  className="min-h-[42px] rounded-xl bg-[#EEF3F0] px-4 text-xs font-semibold text-[#4A6156]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-8 text-center text-xs text-[#52685D]">
              No saved addresses yet. Add your home or frequent receiver address for one-tap booking.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {addresses.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E2EAE5] bg-white p-5"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#52685D]">
                      <span className="font-semibold capitalize text-[#064E3B]">
                        {a.addressType} · {a.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteCustomerAddress(a.id)}
                        aria-label="Delete address"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6C8277] hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-[#0F1F18]">{a.contactName}</p>
                    <p className="mt-0.5 text-xs text-[#4A6156]">
                      {a.houseFlat}, {a.streetArea}, {a.city}, {a.state} –{' '}
                      <span className="font-mono">{a.pincode}</span>
                    </p>
                    <p className="mt-1 font-mono text-xs text-[#064E3B]">{a.mobile}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* PAYMENT HISTORY                                                     */}
      {/* =================================================================== */}
      {section === 'payments' && (
        <div className="overflow-hidden rounded-3xl border border-[#E2EAE5] bg-white">
          <div className="border-b border-[#EEF3F0] px-5 py-4">
            <h2 className="font-display text-base font-bold text-[#0F1F18]">Payment History</h2>
          </div>
          {payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#52685D]">
              No payments recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#EEF3F0]">
              {payments.map((p) => {
                const dateStr = p.createdAt?.toDate
                  ? p.createdAt.toDate().toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Recent';
                return (
                  <div key={p.id} className="flex items-center justify-between gap-4 px-5 py-4">
                    <div>
                      <p className="font-mono text-xs font-bold text-[#064E3B]">
                        AWB {p.awbNumber}
                      </p>
                      <p className="mt-0.5 text-xs text-[#52685D]">
                        {p.gateway.toUpperCase()} · {p.status.replace('_', ' ').toUpperCase()} · {dateStr}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-extrabold tabular-nums text-[#0F1F18]">
                      ₹{p.amount}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* HELP & CUSTOMER SUPPORT                                             */}
      {/* =================================================================== */}
      {section === 'support' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-5">
            {/* Direct Contact Channels */}
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5">
              <h2 className="font-display text-base font-bold text-[#0F1F18]">
                Direct Customer Care
              </h2>
              <p className="mt-1 text-xs text-[#52685D]">
                {supportInfo?.workingHours || 'Mon – Sun, 7:00 AM to 10:00 PM IST'}
              </p>
              <div className="mt-4 space-y-2.5">
                <a
                  href={`tel:${supportInfo?.supportPhoneRaw || '+9118002024726'}`}
                  className="flex min-h-[48px] items-center justify-between rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-4 text-sm font-semibold text-[#064E3B] hover:bg-[#ECFDF5]"
                >
                  <span className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 text-[#16A34A]" />
                    Call Customer Care
                  </span>
                  <span className="font-mono text-xs">{supportInfo?.supportPhone || '+91 1800-202-4726'}</span>
                </a>
                <a
                  href={`https://wa.me/${supportInfo?.whatsappNumber || '919876543210'}?text=${encodeURIComponent(
                    'Hello GramReach Logistics Support, I need assistance with my shipment.'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[48px] items-center justify-between rounded-xl bg-[#16A34A] px-4 text-sm font-bold text-white hover:bg-[#15803D]"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageCircle className="h-4 w-4" />
                    WhatsApp Support
                  </span>
                  <span className="text-xs">Chat Now →</span>
                </a>
              </div>
            </div>

            {/* FAQs Accordion */}
            <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5">
              <h3 className="font-display text-base font-bold text-[#0F1F18]">
                Frequently Asked Questions
              </h3>
              <div className="mt-3 divide-y divide-[#EEF3F0]">
                {(supportInfo?.faqs || []).map((faq, idx) => {
                  const open = openFaqIdx === idx;
                  return (
                    <div key={faq.q} className="py-3">
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(open ? null : idx)}
                        className="flex w-full items-center justify-between gap-3 text-left text-xs font-bold text-[#0F1F18] sm:text-sm"
                      >
                        <span>{faq.q}</span>
                        {open ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-[#16A34A]" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-[#6C8277]" />
                        )}
                      </button>
                      {open && (
                        <p className="mt-2 text-xs leading-relaxed text-[#4A6156]">{faq.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Raise Complaint / Contact Form + Past Tickets */}
          <div className="space-y-5 lg:col-span-7">
            <form
              onSubmit={handleSubmitTicket}
              className="space-y-4 rounded-3xl border border-[#E2EAE5] bg-white p-5 sm:p-6"
            >
              <div>
                <h3 className="font-display text-base font-bold text-[#0F1F18]">
                  Report an Issue or Complaint
                </h3>
                <p className="text-xs text-[#52685D]">
                  Shipment complaint, payment issue, or pickup delay — logged directly to GramReach Support.
                </p>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">Issue Type *</label>
                  <CustomSelect
                    title="Select Issue Type"
                    value={ticketCategory}
                    onChange={(val) =>
                      setTicketCategory(val as SupportTicketRecord['category'])
                    }
                    options={[
                      { value: 'shipment_complaint', label: 'Shipment Complaint' },
                      { value: 'payment_complaint', label: 'Payment Complaint' },
                      { value: 'pickup_issue', label: 'Pickup Delay / Issue' },
                      { value: 'general_inquiry', label: 'General Inquiry' },
                    ]}
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 text-sm text-[#0F1F18] hover:border-[#16A34A]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                    AWB Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={ticketAwb}
                    onChange={(e) => setTicketAwb(e.target.value)}
                    placeholder="e.g. GRL8492014412"
                    className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3 py-2.5 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">Subject *</label>
                <input
                  type="text"
                  maxLength={140}
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="Brief summary of the issue"
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#23382E]">
                  Description *
                </label>
                <textarea
                  rows={4}
                  maxLength={1500}
                  value={ticketDesc}
                  onChange={(e) => setTicketDesc(e.target.value)}
                  placeholder="Explain what happened so our team can resolve it promptly..."
                  className="w-full rounded-xl border border-[#D4E0D9] bg-[#F7F9F8] px-3.5 py-2.5 text-sm"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submittingTicket}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-6 text-sm font-bold text-white hover:bg-[#022C22] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {submittingTicket ? 'Submitting...' : 'Submit Support Ticket'}
              </button>
            </form>

            {supportTickets.length > 0 && (
              <div className="rounded-3xl border border-[#E2EAE5] bg-white p-5">
                <h4 className="font-display text-sm font-bold text-[#0F1F18]">
                  Your Support Tickets ({supportTickets.length})
                </h4>
                <div className="mt-3 divide-y divide-[#EEF3F0]">
                  {supportTickets.map((t) => (
                    <div key={t.id} className="py-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#0F1F18]">{t.subject}</span>
                        <span className="font-mono uppercase text-[#16A34A]">{t.status}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#52685D]">
                        {t.category.replace('_', ' ')} {t.awbNumber ? `· AWB ${t.awbNumber}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* PRIVACY POLICY & TERMS & CONDITIONS                                 */}
      {/* =================================================================== */}
      {section === 'legal' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-3xl border border-[#E2EAE5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">Privacy Policy</h2>
            <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#4A6156]">
              <p>
                GramReach Logistics collects only the sender, receiver, address, and parcel data required to execute doorstep pickup, transit routing, and delivery verification across India.
              </p>
              <p>
                Customer profiles, saved addresses, bookings, and payment records are protected by strict owner-only Cloud Firestore security rules. No customer can read or modify another customer&apos;s shipments.
              </p>
              <p>
                GPS pickup location access requires your explicit device permission and can be revoked anytime from browser or OS settings.
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E2EAE5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#0F1F18]">Terms &amp; Conditions</h2>
            <div className="mt-3 space-y-3 text-xs leading-relaxed text-[#4A6156]">
              <p>
                Final shipping weight is billed on the higher of actual weight or volumetric weight (L×W×H ÷ divisor). Prohibited or hazardous items are strictly disallowed.
              </p>
              <p>
                Cancellations are permitted before parcel pickup. Online payments are processed securely via Razorpay with server-side signature verification.
              </p>
              <p>
                Map pickup selection and shipment route visualization incorporate Google Maps features and are subject to the{' '}
                <a
                  href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#064E3B] underline"
                >
                  Google Maps / Google Earth Additional Terms of Service
                </a>{' '}
                and{' '}
                <a
                  href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#064E3B] underline"
                >
                  Google Privacy Policy
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
