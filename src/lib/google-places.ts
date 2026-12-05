"use client";

import { loadGoogleMaps, pageGoogleMapsKey } from "./google-maps-loader";
import type { Bounds, GooglePlaceApi, GooglePlaceFields, GooglePrediction } from "./place-search";

// Minimal shapes of what is used of the Maps JavaScript API's "places" and "geocoding"
// libraries (Places API (New) and Geocoding API), so no extra type package is needed.
type Text = { text?: string } | null | undefined;
type LatLng = { lat(): number; lng(): number };
type Place = {
  fetchFields(request: { fields: string[] }): Promise<unknown>;
  location?: LatLng | null;
  formattedAddress?: string | null;
  displayName?: string | null;
  addressComponents?: { longText?: string | null; shortText?: string | null; types?: string[] }[];
  viewport?: { toJSON(): Bounds } | null;
};
type PlacePrediction = {
  placeId: string;
  text?: Text;
  mainText?: Text;
  secondaryText?: Text;
  toPlace(): Place;
};
type PlacesLibrary = {
  AutocompleteSessionToken: new () => unknown;
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: Record<string, unknown>): Promise<{
      suggestions: { placePrediction?: PlacePrediction | null }[];
    }>;
  };
};
type GeocodingLibrary = {
  Geocoder: new () => {
    geocode(request: Record<string, unknown>): Promise<{ results: unknown[] }>;
  };
};

function fields(place: Place): GooglePlaceFields {
  return {
    location: place.location ? { lat: place.location.lat(), lng: place.location.lng() } : null,
    formattedAddress: place.formattedAddress ?? null,
    displayName: place.displayName ?? null,
    addressComponents: (place.addressComponents ?? []).flatMap((part) =>
      part.longText
        ? [
            {
              longText: part.longText,
              shortText: part.shortText ?? part.longText,
              types: part.types ?? [],
            },
          ]
        : [],
    ),
    viewport: place.viewport?.toJSON() ?? null,
  };
}

/**
 * Google's place search for this page: Places API (New) suggestions and place details, and the
 * Geocoder. Uses the Maps script and key the page's maps already load; rejects when the page
 * has no key, the script does not load, or a library is missing. Only what the person typed
 * (and, for the address at a point, the point) is sent.
 */
export async function googlePlaceApi(language: string): Promise<GooglePlaceApi> {
  const key = pageGoogleMapsKey();
  if (!key) throw new Error("Google Maps is off");
  const maps = await loadGoogleMaps(key, language);
  const [places, geocoding] = (await Promise.all([
    maps.importLibrary("places"),
    maps.importLibrary("geocoding"),
  ])) as unknown as [PlacesLibrary, GeocodingLibrary];
  if (!places.AutocompleteSuggestion || !places.AutocompleteSessionToken || !geocoding.Geocoder)
    throw new Error("Google Places is not available");
  const geocoder = new geocoding.Geocoder();
  return {
    newSession: () => new places.AutocompleteSessionToken(),
    async suggestions(request) {
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: request.input,
        sessionToken: request.sessionToken,
        ...(request.locationBias ? { locationBias: request.locationBias } : {}),
        ...(request.region ? { region: request.region } : {}),
      });
      return suggestions.flatMap(({ placePrediction: prediction }): GooglePrediction[] => {
        if (!prediction) return [];
        const main = prediction.mainText?.text ?? prediction.text?.text ?? "";
        return [
          {
            placeId: prediction.placeId,
            main,
            secondary: prediction.secondaryText?.text ?? "",
            async fetchFields(names) {
              const place = prediction.toPlace();
              await place.fetchFields({ fields: [...names] });
              return fields(place);
            },
          },
        ];
      });
    },
    async geocode(request) {
      try {
        return (await geocoder.geocode(request)).results;
      } catch (error) {
        // "Nothing found" is an answer; a denial or a limit is a failure.
        if ((error as { code?: unknown } | null)?.code === "ZERO_RESULTS") return [];
        throw error;
      }
    },
  };
}
