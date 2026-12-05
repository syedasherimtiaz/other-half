# OTHER HALF

### Collaborative Virtual Photo Booth --- Product Brief

**Product Type:** Private, shareable, collaborative photo booth web
application\
**Experience:** 4 Poses · 1 Song · 2 People · 2 Cities\
**Primary Goal:** Allow two people to create one shared photo strip,
each completing their own half from separate devices and locations.

------------------------------------------------------------------------

## 1. Product Vision

Build a visually beautiful, nostalgic, interactive photo booth website
inspired by the reference website:

https://maddykim-other-half.pages.dev/

The application should recreate the same fundamental experience, layout,
visual language, typography style, photo strip structure, and
interaction patterns, while allowing small customizations to its color
palette and details.

The experience should feel personal, intimate, playful, and nostalgic
--- like sharing an actual photo booth strip with someone you love.

This is NOT a generic photo collage editor.

It is a collaborative experience where two people complete opposite
halves of the same photo booth strip.

## 2. Core User Journey

### Phase A --- Creator Starts the Photo Booth

The first person (Creator) opens the website.

1.  Landing page displays the photo booth introduction.
2.  User clicks the START button.
3.  A new private photo booth session is created.
4.  The user is presented with a vertical photo strip containing four
    poses.
5.  Each pose is divided into two equal halves:
    -   Left: Your Half
    -   Right: Their Half
6.  The creator uploads their four photographs into their respective
    sections.
7.  The creator can preview, replace, and reposition their photographs.
8.  Once satisfied, they proceed to the music selection and sharing
    stage.

The creator should not need to complete their partner's half.

### Phase B --- Music Selection

The creator selects one song for the entire photo booth experience.

Requirements:

-   Allow the creator to select or upload an audio file where permitted.
-   Display the selected song title and basic playback controls.
-   Allow play, pause, and preview.
-   The song should be associated with the photo booth session.
-   The recipient should receive the same song selection.
-   Audio playback should be synchronized when both users start the
    experience, subject to browser playback restrictions.

Music selection should be simple and visually integrated into the
existing design.

### Phase C --- Share With Partner

After completing their half and selecting a song:

1.  Generate a unique, private session URL.
2.  Display a beautiful sharing screen.
3.  Provide a COPY LINK button.
4.  The creator sends the link to their girlfriend through WhatsApp or
    any other platform.
5.  The session is saved so it can be accessed later.

The link must work across different devices, browsers, and locations.

### Phase D --- Partner Completes Their Half

When the recipient opens the shared link:

1.  Display the same photo booth strip.
2.  The creator's four photographs are already visible.
3.  The recipient's four sections remain empty.
4.  Clearly identify the two sides:
    -   Your Half
    -   Their Half
5.  The recipient uploads four photographs into their own sections.
6.  Allow repositioning, cropping, and replacing photographs.
7.  Display a live preview of the complete strip.
8.  The recipient can preview the selected song.
9.  Once all four photographs are uploaded, the strip becomes complete.

Important: The recipient must not be able to accidentally overwrite the
creator's photographs.

The creator's completed photographs should remain unchanged.

### Phase E --- Final Photo Booth Experience

Once both people have completed their respective halves:

-   Display the complete four-pose photo strip.
-   Show both people's photographs side by side.
-   Maintain the original photo booth frame and proportions.
-   Display the selected song information.
-   Allow the entire experience to be previewed.
-   Provide downloading and sharing options.

The completed strip should look like one cohesive photo booth creation
rather than two separate photo collections.

------------------------------------------------------------------------

## 3. UI/UX Design Requirements

### Design Reference

Use the provided reference website as the primary design inspiration.

The design should closely reproduce its visual identity rather than
introduce an unrelated modern SaaS interface.

### Overall Visual Direction

**Aesthetic:** - Minimalist - Nostalgic - Editorial - Vintage photo
booth - Warm and intimate - Slightly playful

### Color Palette

Use the reference's warm neutral and monochrome palette as the starting
point.

  Element              Color
  -------------------- ----------------------------------
  Main background      Warm off-white / beige (#EFE9E1)
  Primary text         Near-black (#171615)
  Photo frames         Off-white (#F8F6F0)
  Photo placeholders   Deep black (#111110)
  Secondary text       Muted warm gray
  Borders              Subtle warm gray

The palette can be adjusted slightly, but avoid bright gradients, neon
colors, excessive shadows, and generic AI-generated SaaS aesthetics.

### Typography

Typography is a major part of the reference's identity.

Use: - A bold, condensed sans-serif display font for large headings. - A
clean, neutral sans-serif for body text and descriptions. - Bold
uppercase typography for primary actions. - Small, understated labels.

The large typography should resemble the reference's condensed, heavy
editorial style.

Use the original font if its identity, licensing, and availability can
be established. Otherwise, select a close visual alternative.

### Landing Page Layout

Desktop layout:

**Left Section** - Small brand/title label: OTHER HALF - Minimal
decorative star - Large stacked headline:

4 POSES\
1 SONG\
2 CITIES

-   Short description explaining the experience.
-   Black rounded START button with a heart symbol.

**Right Section** - Large vertically oriented photo strip. - Four
horizontal photo rows. - Each row divided vertically into two equal
sections. - Subtle heart decoration around the center divider. -
Off-white vintage paper border. - Slight paper texture and
irregular/scalloped edges.

### Photo Strip Design

This is the most important visual component.

The photo strip must contain exactly four horizontal rows.

Each row consists of:

-   Left photograph.
-   Right photograph.
-   Thin central divider.

The entire strip should have: - A vertical orientation. - A warm
off-white paper frame. - Consistent spacing between rows. - Vintage
photo print aesthetics. - Subtle paper shadows and texture. - A central
dividing line.

Empty slots should initially appear as dark placeholders.

The two sides should be visually distinguishable without making the
design complicated.

### Responsive Design

Desktop: - Two-column composition. - Introduction on the left. - Photo
strip on the right.

Mobile: - Stacked composition. - Introduction at the top. - Photo strip
below. - Upload controls must be touch-friendly. - Preserve the photo
strip's proportions. - Avoid horizontal overflow.

------------------------------------------------------------------------

## 4. Functional Requirements

### Photo Management

-   Upload JPG, JPEG, PNG, and WebP.
-   Support mobile camera/gallery selection.
-   Four photographs per person.
-   Individual image replacement.
-   Image cropping and positioning.
-   Preview before saving.
-   Validate file type and size.
-   Optimize uploaded images.
-   Preserve image quality in final exports.

### Collaborative Session Management

Each photo booth session should have:

-   Unique session ID.
-   Unique shareable URL.
-   Creator's four photographs.
-   Partner's four photographs.
-   Song information.
-   Session creation timestamp.
-   Completion status.
-   Session expiration or retention policy.

Session states:

1.  Created.
2.  Creator's half completed.
3.  Waiting for partner.
4.  Partner's half completed.
5.  Photo booth completed.

Changes should persist across browser refreshes and different devices.

### Real-Time Synchronization

Use real-time updates so that when one person uploads or replaces their
photograph, the other participant can see the updated strip.

Important: - Prevent accidental overwrites. - Validate session ownership
and permissions. - Prevent unauthorized modifications. - Handle
simultaneous updates safely.

### Music Player

-   One song per session.
-   Play/pause functionality.
-   Playback progress.
-   Song title.
-   Audio preview.
-   Handle browser autoplay restrictions.
-   Preserve the selected music throughout the session.

Do not depend on extracting audio from Spotify, YouTube, or other
streaming services. Use permitted audio uploads or properly licensed
music sources.

### Download Functionality

Provide two separate export options.

**Option 1 --- Download Without Song** - Export the complete strip as
PNG. - Optional JPG export. - Preserve the original paper frame and
layout. - High-resolution output. - No interface buttons or upload
controls in the exported image.

**Option 2 --- Download With Song** - Export the complete photo strip as
an MP4 video. - Display the completed strip throughout the video. -
Include the selected song as its audio track. - Allow playback of the
exported video independently of the website. - Maintain the photo
strip's visual proportions.

The MP4 should be generated using a reliable browser or server-side
media-rendering approach.

The application must not pretend that an ordinary PNG contains audio.

------------------------------------------------------------------------

## 5. Suggested Technical Architecture

Use a modern, maintainable architecture.

### Frontend

-   Next.js
-   JavaScript
-   Tailwind CSS
-   React
-   Framer Motion for subtle transitions
-   Canvas API for photo composition and PNG/JPG rendering

### Backend and Database

Recommended: Supabase.

Use: - Supabase PostgreSQL for session and metadata storage. - Supabase
Storage for uploaded photographs and audio assets. - Supabase Realtime
for collaborative updates. - Server-side API routes for secure session
operations.

### Media Processing

-   HTML Canvas for image composition.
-   Web Audio API for audio handling and playback.
-   MediaRecorder or a server-side FFmpeg-based workflow for MP4 export.

Select the export approach based on browser compatibility, output
quality, and audio synchronization requirements.

### Deployment

-   Vercel for frontend and server-side application routes.
-   Supabase for database, storage, and real-time functionality.

------------------------------------------------------------------------

## 6. Data Model

### PhotoBoothSession

-   id
-   creator_token_hash
-   partner_token_hash
-   status
-   song_id
-   created_at
-   updated_at
-   expires_at

### Photo

-   id
-   session_id
-   owner_role (creator / partner)
-   pose_number (1--4)
-   storage_path
-   original_filename
-   created_at
-   updated_at

Enforce a unique combination of session_id, owner_role, and pose_number.

### Song

-   id
-   session_id
-   title
-   artist
-   storage_path or licensed_source_reference
-   duration
-   created_at

The session should reference one selected song.

------------------------------------------------------------------------

## 7. Security and Privacy

This is intended to be a private experience shared between two people.

Requirements:

-   Generate unpredictable session identifiers.
-   Use separate creator and partner permissions.
-   Keep uploaded media private by default.
-   Use signed URLs for accessing private assets.
-   Validate all uploads server-side.
-   Restrict modifications to each participant's own half.
-   Avoid exposing database credentials or storage secrets.
-   Implement basic rate limiting.
-   Provide a way to delete the session and its uploaded media.

No public gallery or searchable photo booth sessions.

------------------------------------------------------------------------

## 8. Important User Experience Details

The website should feel like an experience, not a form.

Prioritize:

-   Smooth page transitions.
-   Subtle hover animations.
-   Beautiful photo reveal animations.
-   Gentle heart-related decorative details.
-   Vintage paper textures.
-   Simple upload interactions.
-   Elegant loading states.
-   Clear completion indicators.
-   Friendly messages when waiting for the other person.

Avoid: - Excessive animations. - Generic dashboard interfaces. -
Unnecessary navigation. - Complex editing tools. - Overly bright
colors. - Excessive UI components.

The photo strip must always remain the visual centerpiece.

------------------------------------------------------------------------

## 9. MVP Development Phases

### Phase 1 --- Visual Foundation

-   Landing page.
-   Typography and color system.
-   Photo strip component.
-   Four-row/two-column frame layout.
-   Responsive design.
-   Initial upload UI.

### Phase 2 --- Creator Experience

-   Create session.
-   Upload four photographs.
-   Crop and reposition images.
-   Save progress.
-   Select song.

### Phase 3 --- Sharing and Collaboration

-   Generate unique shareable URL.
-   Recipient access.
-   Partner photo uploads.
-   Session persistence.
-   Real-time synchronization.
-   Completion status.

### Phase 4 --- Final Exports

-   Full-resolution PNG export.
-   JPG export.
-   MP4 export with music.
-   Download and preview functionality.

### Phase 5 --- Polish and Deployment

-   Animations.
-   Error handling.
-   Mobile optimization.
-   Privacy and security checks.
-   Browser compatibility.
-   Production deployment.

------------------------------------------------------------------------

## 10. Acceptance Criteria

The application is complete when:

1.  A creator can start a new photo booth session.
2.  The creator can upload exactly four photographs.
3.  The creator can select one song.
4.  The application generates a unique shareable URL.
5.  A second person can open the URL from another device.
6.  The second person can see the creator's photographs.
7.  The second person can upload their own four photographs.
8.  Neither participant can accidentally overwrite the other's half.
9.  Both participants can see the completed strip.
10. The selected song can be played by both participants.
11. The final photo strip can be downloaded as PNG/JPG.
12. The final photo strip can be downloaded as an MP4 with music.
13. The session remains accessible after refreshing or reopening the
    link.
14. The application works on desktop and mobile.

------------------------------------------------------------------------

## Final Product Direction

Build an intimate, nostalgic, collaborative photo booth experience.

The reference website should be treated as the primary visual and
interaction reference. Reproduce its overall composition, photo strip
geometry, typography character, warm background, monochrome aesthetic,
and minimal interface.

The product's defining feature is the ability for two people in
different locations to complete opposite halves of the same photo booth
strip, choose one shared song, and download the finished memory.

**4 Poses. 1 Song. 2 Cities. One shared memory.**
