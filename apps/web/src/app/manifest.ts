import { MetadataRoute } from 'next'
import { PWA_SHARE_TARGET_ACCEPT } from '@keyflow/shared'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: 'KEYFLOWOS - Business AI Assistant',
    short_name: 'KEYFLOWOS',
    description: 'Your business AI assistant, with bookings, payments, contacts and daily operations in one place.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    lang: 'en',
    dir: 'ltr',
    background_color: '#000000',
    theme_color: '#F97316',
    orientation: 'portrait-primary',
    categories: ['business', 'productivity', 'finance'],
    prefer_related_applications: false,
    icons: [
      {
        src: '/icons/icon-72x72.png',
        sizes: '72x72',
        type: 'image/png',
      },
      {
        src: '/icons/icon-96x96.png',
        sizes: '96x96',
        type: 'image/png',
      },
      {
        src: '/icons/icon-128x128.png',
        sizes: '128x128',
        type: 'image/png',
      },
      {
        src: '/icons/icon-144x144.png',
        sizes: '144x144',
        type: 'image/png',
      },
      {
        src: '/icons/icon-152x152.png',
        sizes: '152x152',
        type: 'image/png',
      },
      {
        src: '/icons/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-384x384.png',
        sizes: '384x384',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      {
        name: 'New Booking',
        short_name: 'Book',
        description: 'Open Bookings schedule and add an appointment',
        url: '/app/bookings',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Add Contact',
        short_name: 'Contact',
        description: 'Save a customer in 3 fields',
        url: '/app/crm/contacts?new=1',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Log Expense',
        short_name: 'Expense',
        description: 'Record a receipt or supplier cost',
        url: '/app/expenses',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Share & Match Slip',
        short_name: 'Slip',
        description: 'Parse a bank-transfer slip or WhatsApp message',
        url: '/app/share-intake',
        icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
    share_target: {
      action: '/app/share-intake',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
        files: [
          {
            name: 'files',
            accept: [...PWA_SHARE_TARGET_ACCEPT],
          },
        ],
      },
    },
  }
}
