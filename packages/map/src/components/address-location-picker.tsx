"use client"

import { useEffect, useState, type ReactNode } from "react"
import L from "leaflet"
import {
  Circle,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet"

import { Field, FieldDescription, FieldLabel } from "@ims-erp/ui/components/field"
import { Input } from "@ims-erp/ui/components/input"
import { cn } from "@ims-erp/ui/lib/utils"

/** The address fields the picker owns; the form persists only these. */
export type TAddressLocationValue = {
  addressLine: string
  villageId: string | null
  latitude: number | null
  longitude: number | null
}

/** Input text of a coordinate: empty when there is no point. */
function coordinateText(coordinate: number | null): string {
  return coordinate === null ? "" : String(coordinate)
}

/** A typed coordinate, or `null` while the text is empty or not a number. */
function parseCoordinate(text: string): number | null {
  if (text.trim() === "") return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

/** The point two coordinate texts describe: both numbers, or no point. */
function pointOf(
  latitudeText: string,
  longitudeText: string
): { latitude: number | null; longitude: number | null } {
  const latitude = parseCoordinate(latitudeText)
  const longitude = parseCoordinate(longitudeText)
  return latitude === null || longitude === null
    ? { latitude: null, longitude: null }
    : { latitude, longitude }
}

/** User-visible text, resolved by the caller from its i18n bundle. */
export type TAddressLocationPickerLabels = {
  addressLine: string
  addressPlaceholder: string
  map: string
  mapHint: string
  latitude: string
  longitude: string
}

export const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
const INDONESIA_CENTER: [number, number] = [-2.5, 118]
export const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

/** Leaflet 1.x resolves its default marker against the page URL; make it explicit. */
export const markerIcon = L.icon({
  iconUrl: new URL("leaflet/dist/images/marker-icon.png", import.meta.url).href,
  iconRetinaUrl: new URL(
    "leaflet/dist/images/marker-icon-2x.png",
    import.meta.url
  ).href,
  shadowUrl: new URL("leaflet/dist/images/marker-shadow.png", import.meta.url)
    .href,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
})

/** Style of a check-in radius circle (theme-neutral blue, light fill). */
export const RADIUS_PATH_OPTIONS = {
  color: "#2563eb",
  weight: 1.5,
  fillColor: "#3b82f6",
  fillOpacity: 0.12,
}

function MapClickHandler({
  onPick,
  disabled,
}: {
  onPick: (latitude: number, longitude: number) => void
  disabled: boolean
}) {
  useMapEvents({
    click(event) {
      if (!disabled) onPick(event.latlng.lat, event.latlng.lng)
    },
  })
  return null
}

function Recenter({
  latitude,
  longitude,
}: {
  latitude: number | null
  longitude: number | null
}) {
  const map = useMap()

  useEffect(() => {
    if (latitude === null || longitude === null) return
    map.setView([latitude, longitude], Math.max(map.getZoom(), 15))
  }, [latitude, longitude, map])

  return null
}

/**
 * Address text, optional region combobox slot, latitude/longitude inputs and a
 * Leaflet map whose pin is placed by clicking or dragging.
 *
 * @remarks
 * The picker deliberately does **no** reverse lookup, geocoding or region
 * fly-to: the three inputs are independent and the user owns the point
 * placement. A pin is optional at this layer; the owning form decides whether
 * its address needs one.
 */
export function AddressLocationPicker({
  value,
  onChange,
  labels,
  children,
  disabled = false,
  className,
  mapHeight = "20rem",
  radiusMeters = null,
}: {
  value: TAddressLocationValue
  onChange: (next: TAddressLocationValue) => void
  labels: TAddressLocationPickerLabels
  /**
   * Radius in metres drawn as an `L.circle` around the pin (project sites),
   * redrawn whenever it changes. Null or omitted = no circle.
   */
  radiusMeters?: number | null
  /** Region combobox (province → village) rendered above the map. */
  children?: ReactNode
  disabled?: boolean
  className?: string
  mapHeight?: string
}) {
  const hasPoint = value.latitude !== null && value.longitude !== null
  const center: [number, number] = hasPoint
    ? [value.latitude as number, value.longitude as number]
    : INDONESIA_CENTER

  function setPoint(latitude: number | null, longitude: number | null) {
    if (latitude === null || longitude === null) {
      onChange({ ...value, latitude: null, longitude: null })
      return
    }
    onChange({ ...value, latitude, longitude })
  }

  // The two inputs keep their own text: typing the latitude while the
  // longitude is still empty must not wipe it (the point is a pair). A map
  // click or drag rewrites both texts from the new point.
  const [latitudeText, setLatitudeText] = useState(coordinateText(value.latitude))
  const [longitudeText, setLongitudeText] = useState(coordinateText(value.longitude))
  const typedPoint = pointOf(latitudeText, longitudeText)
  const pointChangedElsewhere =
    typedPoint.latitude !== value.latitude || typedPoint.longitude !== value.longitude
  useEffect(() => {
    if (!pointChangedElsewhere) return
    setLatitudeText(coordinateText(value.latitude))
    setLongitudeText(coordinateText(value.longitude))
    // Only the stored point decides; the texts are compared, not tracked.
  }, [value.latitude, value.longitude])

  function setCoordinate(axis: "latitude" | "longitude", raw: string) {
    const latitude = axis === "latitude" ? raw : latitudeText
    const longitude = axis === "longitude" ? raw : longitudeText
    if (axis === "latitude") setLatitudeText(raw)
    else setLongitudeText(raw)
    // A point only when both texts are numbers; otherwise no point yet.
    const next = pointOf(latitude, longitude)
    setPoint(next.latitude, next.longitude)
  }

  return (
    // Fields first, then the map at the full width of its container (owner,
    // 2026-12-07): a half-width map is too small to place a pin in a dialog.
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel htmlFor="address-line">{labels.addressLine}</FieldLabel>
          <Input
            id="address-line"
            value={value.addressLine}
            placeholder={labels.addressPlaceholder}
            disabled={disabled}
            onChange={(event) =>
              onChange({ ...value, addressLine: event.target.value })
            }
          />
        </Field>

        {children}

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="address-latitude">
              {labels.latitude}
            </FieldLabel>
            <Input
              id="address-latitude"
              type="number"
              inputMode="decimal"
              step="any"
              min={-90}
              max={90}
              value={latitudeText}
              disabled={disabled}
              onChange={(event) => setCoordinate("latitude", event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="address-longitude">
              {labels.longitude}
            </FieldLabel>
            <Input
              id="address-longitude"
              type="number"
              inputMode="decimal"
              step="any"
              min={-180}
              max={180}
              value={longitudeText}
              disabled={disabled}
              onChange={(event) =>
                setCoordinate("longitude", event.target.value)
              }
            />
          </Field>
        </div>
      </div>

      <Field className="min-w-0">
        <FieldLabel>{labels.map}</FieldLabel>
        <div
          className="isolate overflow-hidden rounded-lg border"
          style={{ height: mapHeight }}
        >
          <MapContainer
            center={center}
            zoom={hasPoint ? 15 : 5}
            scrollWheelZoom={false}
            className="h-full w-full"
            attributionControl
          >
            <TileLayer
              url={import.meta.env.VITE_MAP_TILE_URL || DEFAULT_TILE_URL}
              attribution={ATTRIBUTION}
            />
            <MapClickHandler
              onPick={(latitude, longitude) => setPoint(latitude, longitude)}
              disabled={disabled}
            />
            <Recenter latitude={value.latitude} longitude={value.longitude} />
            {hasPoint && radiusMeters !== null && radiusMeters > 0 ? (
              <Circle
                center={[value.latitude as number, value.longitude as number]}
                radius={radiusMeters}
                pathOptions={RADIUS_PATH_OPTIONS}
                interactive={false}
              />
            ) : null}
            {hasPoint ? (
              <Marker
                position={[value.latitude as number, value.longitude as number]}
                icon={markerIcon}
                draggable={!disabled}
                eventHandlers={{
                  dragend(event) {
                    const point = event.target.getLatLng()
                    setPoint(point.lat, point.lng)
                  },
                }}
              />
            ) : null}
          </MapContainer>
        </div>
        <FieldDescription>{labels.mapHint}</FieldDescription>
      </Field>
    </div>
  )
}
