import React, { useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation } from 'lucide-react';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];
const INDIA_CENTER = { lat: 21.1458, lng: 79.0882 };

export function MapsProvider({ children }: { children: React.ReactNode }) {
  if (!MAPS_API_KEY) {
    return <>{children}</>;
  }
  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      libraries={['marker']}
      language="en"
      region="IN"
    >
      {children}
    </APIProvider>
  );
}

// =============================================================================
// 1. INTERACTIVE PICKUP PIN MAP (STEP 1 GPS SELECTION)
// =============================================================================

export function PickupLocationMap({
  lat,
  lng,
  onSelectLocation,
}: {
  lat: number | null;
  lng: number | null;
  onSelectLocation: (coords: { lat: number; lng: number }) => void;
}) {
  const center =
    typeof lat === 'number' && typeof lng === 'number'
      ? { lat, lng }
      : { lat: 28.6139, lng: 77.209 };

  if (!MAPS_API_KEY) {
    return (
      <div className="flex h-44 flex-col items-center justify-center rounded-2xl border border-[#E2EAE5] bg-[#EEF3F0] p-4 text-center">
        <MapPin className="h-5 w-5 text-[#064E3B]" />
        <p className="mt-2 text-xs font-semibold text-[#0F1F18]">
          Interactive map preview unavailable
        </p>
        <p className="mt-1 text-xs text-[#4A6156]">
          Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to display Google Maps pins.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-[#EEF3F0]">
      <div className="h-52 w-full">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          center={center}
          defaultZoom={typeof lat === 'number' ? 15 : 5}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          onClick={(ev) => {
            const latLng = ev.detail.latLng;
            if (latLng) {
              onSelectLocation({ lat: latLng.lat, lng: latLng.lng });
            }
          }}
          style={{ width: '100%', height: '100%' }}
        >
          {typeof lat === 'number' && typeof lng === 'number' && (
            <AdvancedMarker position={{ lat, lng }} title="Selected Pickup Point">
              <Pin background="#16A34A" borderColor="#064E3B" glyphColor="#FFFFFF" />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>
      <div className="flex items-center justify-between bg-white px-3.5 py-2 text-xs text-[#4A6156]">
        <span>Tap anywhere on the map to adjust your pickup pin</span>
        {typeof lat === 'number' && typeof lng === 'number' && (
          <span className="font-mono text-[11px] tabular-nums text-[#064E3B]">
            {lat.toFixed(4)}, {lng.toFixed(4)}
          </span>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// 2. LIVE SHIPMENT TRACKING MAP (NEVER SHOWS FAKE LIVE GPS)
// =============================================================================

function FitBoundsHelper({
  points,
}: {
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(13);
      return;
    }
    if (!coreLib) return;
    const bounds = new coreLib.LatLngBounds();
    points.forEach((p) => bounds.extend(p));
    map.fitBounds(bounds, 56);
  }, [map, coreLib, points]);

  return null;
}

function AnchoredMarker({
  position,
  title,
  subtitle,
  bg,
  border,
}: {
  position: { lat: number; lng: number };
  title: string;
  subtitle: string;
  bg: string;
  border: string;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={title}
        onClick={() => setOpen((o) => !o)}
      >
        <Pin background={bg} borderColor={border} glyphColor="#FFFFFF" />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)}>
          <div className="p-1 text-xs">
            <p className="font-semibold text-[#0F1F18]">{title}</p>
            <p className="mt-0.5 text-[#4A6156]">{subtitle}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function ShipmentTrackingMap({
  origin,
  destination,
  liveCourier,
}: {
  origin?: { lat: number; lng: number; label: string } | null;
  destination?: { lat: number; lng: number; label: string } | null;
  liveCourier?: {
    lat: number;
    lng: number;
    employeeName: string;
    updatedLabel?: string;
  } | null;
}) {
  const points: Array<{ lat: number; lng: number }> = [];
  if (origin) points.push({ lat: origin.lat, lng: origin.lng });
  if (destination) points.push({ lat: destination.lat, lng: destination.lng });
  if (liveCourier) points.push({ lat: liveCourier.lat, lng: liveCourier.lng });

  if (!MAPS_API_KEY) {
    return (
      <div className="flex h-56 flex-col items-center justify-center rounded-2xl border border-[#E2EAE5] bg-[#EEF3F0] p-5 text-center">
        <Navigation className="h-5 w-5 text-[#064E3B]" />
        <p className="mt-2 text-sm font-semibold text-[#0F1F18]">Google Maps Tracking</p>
        <p className="mt-1 max-w-sm text-xs text-[#4A6156]">
          Add <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> to view origin, destination, and real-time delivery executive coordinates on Google Maps.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E2EAE5] bg-white">
      <div className="h-64 w-full sm:h-72">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={points[0] || INDIA_CENTER}
          defaultZoom={5}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={ATTRIBUTION_IDS}
          style={{ width: '100%', height: '100%' }}
        >
          <FitBoundsHelper points={points} />

          {origin && (
            <AnchoredMarker
              position={{ lat: origin.lat, lng: origin.lng }}
              title="Pickup Origin"
              subtitle={origin.label}
              bg="#064E3B"
              border="#022C22"
            />
          )}

          {destination && (
            <AnchoredMarker
              position={{ lat: destination.lat, lng: destination.lng }}
              title="Delivery Destination"
              subtitle={destination.label}
              bg="#16A34A"
              border="#064E3B"
            />
          )}

          {liveCourier && (
            <AnchoredMarker
              position={{ lat: liveCourier.lat, lng: liveCourier.lng }}
              title={`Executive: ${liveCourier.employeeName}`}
              subtitle={liveCourier.updatedLabel || 'Live GPS transmitted'}
              bg="#D97706"
              border="#92400E"
            />
          )}
        </GoogleMap>
      </div>

      {/* Honest GPS Status Strip — strictly truthful, never simulated */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2EAE5] bg-[#F7F9F8] px-4 py-2.5 text-xs text-[#33463D]">
        <div className="flex items-center gap-3">
          <span>Origin: {origin ? origin.label : 'Pending'}</span>
          <span aria-hidden="true">·</span>
          <span>Destination: {destination ? destination.label : 'Pending'}</span>
        </div>
        {liveCourier ? (
          <span className="font-medium text-[#064E3B]">
            Live GPS active ({liveCourier.employeeName}
            {liveCourier.updatedLabel ? ` · ${liveCourier.updatedLabel}` : ''})
          </span>
        ) : (
          <span className="text-[#52685D]">
            Live courier GPS will appear once an assigned executive begins transit.
          </span>
        )}
      </div>
    </div>
  );
}
