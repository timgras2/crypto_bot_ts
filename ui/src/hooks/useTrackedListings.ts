import { useState, useEffect } from 'react';
import type { TrackedListing, ApiResponse } from '../types';

const API_BASE_URL = `http://${window.location.hostname}:3001`;

export function useTrackedListings() {
  const [listings, setListings] = useState<TrackedListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTrackedListings = async () => {
    try {
      setError(null);
      const response = await fetch(`${API_BASE_URL}/api/listings/tracked`);
      const result: ApiResponse<TrackedListing[]> = await response.json();
      
      if (result.success && result.data) {
        setListings(result.data);
      } else {
        setError('Failed to fetch tracked listings');
      }
    } catch (err) {
      setError('Network error fetching tracked listings');
      console.error('Error fetching tracked listings:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTrackedListings();
    
    // Poll for updates every 5 seconds
    const interval = setInterval(fetchTrackedListings, 5000);
    
    return () => clearInterval(interval);
  }, []);

  return {
    listings,
    loading,
    error,
    refresh: fetchTrackedListings,
  };
}
