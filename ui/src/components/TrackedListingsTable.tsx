import React from 'react';
import { useTrackedListings } from '../hooks/useTrackedListings';

const TrackedListingsTable: React.FC = () => {
  const { listings, loading, error } = useTrackedListings();

  const formatDateTime = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleString();
  };

  if (loading) {
    return (
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700 shadow-md'>
        <h2 className='text-lg font-semibold text-gray-900 dark:text-white mb-4'>👁️ Tracked Listings</h2>
        <div className='text-gray-600 dark:text-gray-400'>Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700 shadow-md'>
        <h2 className='text-lg font-semibold text-gray-900 dark:text-white mb-4'>👁️ Tracked Listings</h2>
        <div className='text-red-600 dark:text-red-400'>Error: {error}</div>
      </div>
    );
  }

  return (
    <div className='bg-white dark:bg-gray-800 rounded-lg p-6 border border-gray-200 dark:border-gray-700 shadow-md'>
      <h2 className='text-lg font-semibold text-gray-900 dark:text-white mb-4'>
        👁️ Tracked Listings ({listings.length})
      </h2>

      {listings.length === 0 ? (
        <div className='text-gray-600 dark:text-gray-400 text-center py-8'>
          No tracked listings yet.
        </div>
      ) : (
        <div className='overflow-x-auto'>
          <table className='w-full text-sm'>
            <thead>
              <tr className='text-gray-600 dark:text-gray-400 border-b border-gray-300 dark:border-gray-700'>
                <th className='text-left p-3'>Symbol</th>
                <th className='text-left p-3'>Tracked At</th>
                <th className='text-right p-3'>Start Price</th>
                <th className='text-right p-3'>End Price</th>
                <th className='text-right p-3'>High Price</th>
                <th className='text-right p-3'>Low Price</th>
                <th className='text-right p-3'>Change</th>
                <th className='text-right p-3'>Duration (min)</th>
              </tr>
            </thead>
            <tbody>
              {listings.map((listing) => (
                <tr key={listing.symbol + listing.trackedAt} className='border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700'>
                  <td className='p-3 text-gray-900 dark:text-white font-mono'>{listing.symbol}</td>
                  <td className='p-3 text-gray-700 dark:text-gray-300 font-mono text-xs'>
                    {formatDateTime(listing.trackedAt)}
                  </td>
                  <td className='p-3 text-right font-mono text-gray-600 dark:text-gray-400'>{listing.startPrice}</td>
                  <td className='p-3 text-right font-mono text-gray-600 dark:text-gray-400'>{listing.endPrice}</td>
                  <td className='p-3 text-right font-mono text-green-500'>{listing.highPrice}</td>
                  <td className='p-3 text-right font-mono text-red-500'>{listing.lowPrice}</td>
                  <td className={`p-3 text-right font-mono ${parseFloat(listing.percentageChange) >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                    {listing.percentageChange}%
                  </td>
                  <td className='p-3 text-right font-mono text-gray-600 dark:text-gray-400'>{listing.trackingDuration}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default TrackedListingsTable;
