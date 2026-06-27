# RENTIVA.ai Copilot Instructions

## Project Overview
RENTIVA.ai is a hybrid property management application combining static HTML pages with Next.js for authentication, Firebase for backend services, and Socket.io for real-time chat. The app manages rental properties, generates payment slips, and provides AI-powered insights.

## Architecture
- **Frontend**: Static HTML pages in `public/` with inline CSS, enhanced by Next.js layout for Firebase auth context
- **Backend**: Firebase Auth + Firestore for user management and chat persistence, Socket.io server for real-time messaging
- **Data Storage**: Local storage for tenant/payment data, Firestore for chat messages and user profiles
- **Build**: Next.js static export (`output: 'export'` in next.config.js) generates static files

## Key Components
- **Auth**: Firebase Auth via `context/AuthContext.tsx` - wrap components with `<AuthProvider>`
- **Chat**: Socket.io integration in `server.js` with Firestore persistence for messages
- **Tenant Management**: Local storage-based CRUD operations in static HTML pages
- **Payment Slips**: Dynamic generation with electricity/water/other charges calculation

## Development Workflows
- **Full Development**: Run `npm run dev:socket` to start Next.js dev server + Socket.io server on port 3001
- **Frontend Only**: `npm run dev` for Next.js static export development
- **Chat Testing**: Use `scripts/verify-chat.js` to test Socket.io connections
- **Build**: `npm run build` generates static files in `out/` directory

## Coding Patterns
- **Styling**: Inline CSS with CSS variables in `:root`, Tailwind utility classes for responsive design
- **State Management**: React hooks for auth state, localStorage API for tenant data persistence
- **Firebase Integration**: Import from `@/lib/firebase.ts`, use Firestore rules for security
- **Real-time Features**: Socket.io events: `chatMessage`, `editMessage`, `loadHistory`
- **File Structure**: Static HTML in `public/`, Next.js layout in `app/`, server logic in root `server.js`

## Common Tasks
- **Add New Page**: Create HTML file in `public/` with consistent CSS variables and responsive design
- **Modify Auth Flow**: Update `context/AuthContext.tsx` and Firestore rules in `firestore.rules`
- **Extend Chat**: Modify `server.js` for new Socket.io events, update Firestore security rules
- **Add Tenant Fields**: Update localStorage schema in HTML files, ensure backward compatibility

## Deployment Notes
- Static export allows deployment to any CDN/static host
- Firebase config requires environment variables for production
- Socket.io server needs separate deployment for real-time features</content>
<parameter name="filePath">/Users/adrikamandal/Documents/My Projects/RENTIVA.ai/.github/copilot-instructions.md