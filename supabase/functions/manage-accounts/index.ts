import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const accountRoles = ['user', 'driver', 'admin', 'guard'] as const;
type AccountRole = typeof accountRoles[number];
const internalAuthDomain = 'accounts.live-track.invalid';
const passwordPolicyError = 'Passwords must be 8 to 72 characters and include at least one letter, one number, and one special character.';
const accountDepartments = [
  'Engineering',
  'Finance',
  'Provincial',
  'OGM',
  'COA',
  'Admin',
  'Legal',
  'PMO',
  'Public Affairs',
  'Sports',
  'Merchandising',
  'PPS',
  'Corplan',
  'DMIS',
  'news',
  'PTEA'
] as const;

const jsonResponse = (status: number, body: Record<string, unknown>) => new Response(
  JSON.stringify(body),
  { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const getText = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const isValidPassword = (value: string) => (
  value.length >= 8
  && value.length <= 72
  && /[A-Za-z]/.test(value)
  && /[0-9]/.test(value)
  && /[^A-Za-z0-9\s]/.test(value)
);
const isCustomDepartment = (value: string) => /^[A-Z][A-Z0-9 &().'-]{1,49}$/.test(value);
const isAllowedDepartment = (value: string) => (
  accountDepartments.includes(value as typeof accountDepartments[number])
  || isCustomDepartment(value)
);

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse(405, { error: 'Use POST to manage accounts.' });

  const authorization = request.headers.get('Authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return jsonResponse(401, { error: 'Sign in as an Admin to manage accounts.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(500, { error: 'Supabase account-management settings are missing.' });
  }

  const callerClient = createClient(supabaseUrl, anonKey);
  const { data: { user }, error: authError } = await callerClient.auth.getUser(token);
  if (authError || !user) return jsonResponse(401, { error: 'Your session is invalid. Sign in again.' });

  const authenticatedClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const { data: callerProfile, error: roleError } = await authenticatedClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (roleError) return jsonResponse(500, { error: `Could not verify Admin access: ${roleError.message}` });
  if (callerProfile?.role !== 'admin') {
    return jsonResponse(403, { error: 'Only an authorized Admin can manage accounts.' });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: 'The request is not valid JSON.' });
  }
  if (!isRecord(payload)) return jsonResponse(400, { error: 'A valid account action is required.' });

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const action = getText(payload.action);
  if (action === 'list') {
    const { data: accounts, error } = await serviceClient
      .from('managed_accounts')
      .select('id, username, role, created_at, auth_user_id')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return jsonResponse(500, { error: `Could not load accounts: ${error.message}` });

    const { data: profiles, error: profilesError } = await serviceClient
      .from('profiles')
      .select('id, full_name, first_name, last_name, email, role, department, phone_number, employee_id');
    if (profilesError) {
      return jsonResponse(500, { error: `Could not load account profiles: ${profilesError.message}` });
    }
    const { data: registrationRequests, error: registrationRequestsError } = await serviceClient
      .from('account_registration_requests')
      .select('id, employee_id, full_name, requested_role, phone_number, department, id_image_path, status, submitted_at, reviewed_at, created_account_id')
      .order('submitted_at', { ascending: false })
      .limit(200);
    if (registrationRequestsError) {
      return jsonResponse(500, { error: `Could not load ID registration requests: ${registrationRequestsError.message}` });
    }
    const requestsWithPhotos = (registrationRequests || []).filter((request) => request.id_image_path);
    const { data: signedImages, error: signedImagesError } = requestsWithPhotos.length
      ? await serviceClient.storage
        .from('ptv-id-registration-photos')
        .createSignedUrls(requestsWithPhotos.map((request) => request.id_image_path), 15 * 60)
      : { data: [], error: null };
    if (signedImagesError) {
      return jsonResponse(500, { error: `Could not open ID photos for Admin review: ${signedImagesError.message}` });
    }
    const failedSignedImage = (signedImages || []).find((image) => image.error);
    if (failedSignedImage) {
      return jsonResponse(500, { error: `Could not open an ID photo for Admin review: ${failedSignedImage.error}` });
    }
    const imageUrlByPath = new Map(
      (signedImages || []).map((image) => [image.path, image.signedUrl])
    );
    const registrationRequestsWithImages = (registrationRequests || []).map((request) => {
      const { id_image_path: imagePath, ...requestDetails } = request;
      return {
        ...requestDetails,
        id_image_url: imagePath ? imageUrlByPath.get(imagePath) || null : null
      };
    });

    const profilesByUserId = new Map((profiles || []).map((profile) => [profile.id, profile]));
    const managedUserIds = new Set((accounts || []).map((account) => account.auth_user_id));
    const managedAccounts = (accounts || []).map((account) => {
      const profile = profilesByUserId.get(account.auth_user_id);
      return {
        id: account.id,
        auth_user_id: account.auth_user_id,
        username: account.username,
        login_identifier: account.username,
        email: profile?.email || null,
        full_name: profile?.full_name || null,
        first_name: profile?.first_name || null,
        last_name: profile?.last_name || null,
        role: account.role,
        department: profile?.department || null,
        phone_number: profile?.phone_number || null,
        employee_id: profile?.employee_id || null,
        created_at: account.created_at,
        status: 'Active',
        can_manage: true
      };
    });
    const profileAccounts = (profiles || [])
      .filter((profile) => (
        ['user', 'driver', 'admin', 'guard'].includes(profile.role)
        && !managedUserIds.has(profile.id)
      ))
      .map((profile) => ({
        id: profile.id,
        auth_user_id: profile.id,
        username: profile.email?.split('@')[0] || profile.full_name || 'Unknown account',
        login_identifier: profile.email?.toLowerCase().endsWith(`@${internalAuthDomain}`)
          ? profile.email.split('@')[0]
          : profile.email || profile.full_name || 'Unknown account',
        email: profile.email || null,
        full_name: profile.full_name || null,
        first_name: profile.first_name || null,
        last_name: profile.last_name || null,
        role: profile.role,
        department: profile.department || null,
        phone_number: profile.phone_number || null,
        employee_id: profile.employee_id || null,
        status: 'Active',
        can_manage: false
      }));

    return jsonResponse(200, {
      accounts: [...managedAccounts, ...profileAccounts],
      registration_requests: registrationRequestsWithImages
    });
  }
  if (action === 'review-registration') {
    const requestId = getText(payload.requestId);
    const decision = getText(payload.decision);
    const requestedRole = getText(payload.role);
    const employeeId = getText(payload.employeeId).toUpperCase();
    const fullName = getText(payload.fullName);
    const phoneNumber = getText(payload.phoneNumber);
    const department = getText(payload.department);
    if (!requestId || (decision !== 'approve' && decision !== 'reject')) {
      return jsonResponse(400, { error: 'Choose a registration request and a valid review decision.' });
    }
    if (decision === 'approve') {
      if (requestedRole !== 'user' && requestedRole !== 'driver' && requestedRole !== 'guard') {
        return jsonResponse(400, { error: 'Choose whether this approved ID will create a User, Driver, or Guard account.' });
      }
      if (!/^[A-Z0-9][A-Z0-9._/-]{1,63}$/.test(employeeId)) {
        return jsonResponse(400, { error: 'Enter the PTV employee ID shown on the uploaded photo.' });
      }
      if (!fullName || fullName.length > 150) {
        return jsonResponse(400, { error: 'Enter the applicant full name shown on the PTV ID.' });
      }
      const phoneDigitCount = phoneNumber.replace(/\D/g, '').length;
      if (
        phoneNumber.length > 32
        || !/^\+?[0-9][0-9(). -]*$/.test(phoneNumber)
        || phoneDigitCount < 7
        || phoneDigitCount > 15
      ) {
        return jsonResponse(400, { error: 'Enter a valid contact phone number with 7 to 15 digits.' });
      }
      if (requestedRole === 'user' && !isAllowedDepartment(department)) {
        return jsonResponse(400, { error: 'Choose a listed department or enter a valid custom department in uppercase.' });
      }
      if (requestedRole !== 'user' && department) {
        return jsonResponse(400, { error: 'Departments can only be assigned to User accounts.' });
      }
    }

    const { data: registrationRequest, error: registrationRequestError } = await serviceClient
      .from('account_registration_requests')
      .select('id, employee_id, requested_role, phone_number, department, id_image_path, status')
      .eq('id', requestId)
      .maybeSingle();
    if (registrationRequestError) {
      return jsonResponse(500, { error: `Could not load the registration request: ${registrationRequestError.message}` });
    }
    if (!registrationRequest) return jsonResponse(404, { error: 'The registration request could not be found.' });
    if (registrationRequest.status !== 'pending') {
      return jsonResponse(409, { error: 'Only pending registration requests can be reviewed.' });
    }

    if (decision === 'approve') {
      if (!registrationRequest.id_image_path) {
        return jsonResponse(400, { error: 'This request has no PTV ID photo to review.' });
      }
      if (requestedRole === 'user' && !isAllowedDepartment(department)) {
        return jsonResponse(400, { error: 'This User registration request must have a valid department.' });
      }

      const { data: existingProfiles, error: existingProfilesError } = await serviceClient
        .from('profiles')
        .select('id, employee_id')
        .not('employee_id', 'is', null);
      if (existingProfilesError) {
        return jsonResponse(500, { error: `Could not verify the PTV ID: ${existingProfilesError.message}` });
      }
      if ((existingProfiles || []).some((profile) => (
        typeof profile.employee_id === 'string'
        && profile.employee_id.trim().toUpperCase() === employeeId
      ))) {
        return jsonResponse(409, { error: 'This PTV ID is already linked to an account.' });
      }
      const { data: existingRequest, error: existingRequestError } = await serviceClient
        .from('account_registration_requests')
        .select('id')
        .eq('employee_id', employeeId)
        .neq('id', requestId)
        .in('status', ['pending', 'approved', 'account_created'])
        .limit(1)
        .maybeSingle();
      if (existingRequestError) {
        return jsonResponse(500, { error: `Could not check for duplicate PTV ID requests: ${existingRequestError.message}` });
      }
      if (existingRequest) {
        return jsonResponse(409, { error: 'This PTV ID already has another active registration request.' });
      }
    }

    const { data: reviewedRequest, error: reviewError } = await serviceClient
      .from('account_registration_requests')
      .update({
        status: decision === 'approve' ? 'approved' : 'rejected',
        requested_role: decision === 'approve' ? requestedRole : registrationRequest.requested_role,
        employee_id: decision === 'approve' ? employeeId : null,
        full_name: decision === 'approve' ? fullName : null,
        phone_number: decision === 'approve' ? phoneNumber : null,
        department: decision === 'approve' && requestedRole === 'user' ? department : null,
        reviewed_at: new Date().toISOString(),
        reviewed_by: user.id
      })
      .eq('id', requestId)
      .eq('status', 'pending')
      .select('id, status, requested_role, employee_id, full_name, phone_number, department')
      .maybeSingle();
    if (reviewError) {
      if (reviewError.code === '23505') {
        return jsonResponse(409, { error: 'This PTV ID already has another active registration request.' });
      }
      return jsonResponse(500, { error: `Could not update the registration request: ${reviewError.message}` });
    }
    if (!reviewedRequest) {
      return jsonResponse(409, { error: 'This registration request was already reviewed.' });
    }

    return jsonResponse(200, { request: reviewedRequest });
  }
  if (action === 'reset-password' || action === 'delete' || action === 'update') {
    const accountId = getText(payload.accountId);
    if (!accountId) return jsonResponse(400, { error: 'Choose an account.' });

    const { data: managedAccount, error: managedAccountError } = await serviceClient
      .from('managed_accounts')
      .select('id, username, role, auth_user_id')
      .eq('id', accountId)
      .maybeSingle();
    if (managedAccountError) {
      return jsonResponse(500, { error: `Could not load the account: ${managedAccountError.message}` });
    }
    const authUserId = managedAccount?.auth_user_id || accountId;
    const { data: profile, error: profileError } = await serviceClient
      .from('profiles')
      .select('id, full_name, email, role, department, phone_number')
      .eq('id', authUserId)
      .maybeSingle();
    if (profileError) {
      return jsonResponse(500, { error: `Could not load the account profile: ${profileError.message}` });
    }
    if (!profile) return jsonResponse(404, { error: 'The account could not be found.' });

    const role = managedAccount?.role || profile.role;
    const username = managedAccount?.username || profile.email?.split('@')[0] || profile.full_name || 'Unknown account';
    if (!['user', 'driver', 'guard'].includes(role)) {
      return jsonResponse(403, { error: 'Only User, Driver, and Guard accounts can be changed or deleted.' });
    }

    if (action === 'reset-password') {
      const password = typeof payload.password === 'string' ? payload.password : '';
      if (!isValidPassword(password)) {
        return jsonResponse(400, { error: passwordPolicyError });
      }

      const { error: passwordError } = await serviceClient.auth.admin.updateUserById(
        authUserId,
        { password }
      );
      if (passwordError) {
        return jsonResponse(500, { error: `Could not reset the password: ${passwordError.message}` });
      }

      return jsonResponse(200, {
        success: true,
        username,
        role
      });
    }

    if (action === 'delete') {
      const { error: deleteError } = await serviceClient.auth.admin.deleteUser(authUserId);
      const authUserMissing = deleteError?.status === 404 || deleteError?.code === 'user_not_found';
      if (deleteError && !authUserMissing) {
        return jsonResponse(409, {
          error: `Could not delete the account and linked history: ${deleteError.message}`
        });
      }

      const { data: deletedProfile, error: profileDeleteError } = await serviceClient
        .from('profiles')
        .delete()
        .eq('id', authUserId)
        .eq('role', role)
        .select('id')
        .maybeSingle();
      if (profileDeleteError) {
        return jsonResponse(409, {
          error: `Could not delete the account profile and linked history: ${profileDeleteError.message}`
        });
      }
      if (!deletedProfile) {
        return jsonResponse(404, { error: 'The account profile could not be found.' });
      }

      return jsonResponse(200, {
        deleted: true,
        username,
        role
      });
    }

    const loginIdentifier = getText(payload.loginIdentifier).toLowerCase();
    const fullName = getText(payload.fullName);
    const updatedRole = getText(payload.role);
    const phoneNumber = getText(payload.phoneNumber);
    const department = getText(payload.department);
    const password = typeof payload.password === 'string' ? payload.password : '';
    const hasEmail = loginIdentifier.includes('@');
    const updatedUsername = hasEmail ? loginIdentifier.split('@')[0] : loginIdentifier;
    if (managedAccount && hasEmail) {
      return jsonResponse(400, { error: 'Managed account login names cannot be email addresses.' });
    }
    if ((!hasEmail || managedAccount) && !/^[a-z0-9._-]{3,32}$/.test(updatedUsername)) {
      return jsonResponse(400, { error: 'Use 3 to 32 letters, numbers, dots, underscores, or hyphens for the login name.' });
    }
    if (hasEmail && (
      loginIdentifier.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginIdentifier)
    )) {
      return jsonResponse(400, { error: 'Enter a valid login email address.' });
    }
    if (!fullName || fullName.length > 150) {
      return jsonResponse(400, { error: 'Enter a display name with no more than 150 characters.' });
    }
    if (updatedRole !== 'user' && updatedRole !== 'driver' && updatedRole !== 'guard') {
      return jsonResponse(400, { error: 'Accounts can only be changed to User, Driver, or Guard.' });
    }
    if (phoneNumber.length > 32) {
      return jsonResponse(400, { error: 'Phone numbers must be 32 characters or fewer.' });
    }
    const phoneDigitCount = phoneNumber.replace(/\D/g, '').length;
    if (!/^\+?[0-9][0-9(). -]*$/.test(phoneNumber) || phoneDigitCount < 7 || phoneDigitCount > 15) {
      return jsonResponse(400, { error: 'Enter a valid phone number with 7 to 15 digits.' });
    }
    if (updatedRole === 'user' && !isAllowedDepartment(department)) {
      return jsonResponse(400, { error: 'Choose a listed department or enter a valid custom department in uppercase.' });
    }
    if (updatedRole !== 'user' && department) {
      return jsonResponse(400, { error: 'Departments can only be assigned to User accounts.' });
    }
    if (password && !isValidPassword(password)) {
      return jsonResponse(400, { error: passwordPolicyError });
    }

    const targetEmail = managedAccount || !hasEmail
      ? `${updatedUsername}@${internalAuthDomain}`
      : loginIdentifier;
    if (managedAccount) {
      const { data: duplicateAccount, error: duplicateError } = await serviceClient
        .from('managed_accounts')
        .select('id')
        .eq('username', updatedUsername)
        .neq('id', managedAccount.id)
        .maybeSingle();
      if (duplicateError) {
        return jsonResponse(500, { error: `Could not check the login name: ${duplicateError.message}` });
      }
      if (duplicateAccount) return jsonResponse(409, { error: 'That account name is already in use.' });
    }

    const { data: authUserData, error: authUserError } = await serviceClient.auth.admin.getUserById(authUserId);
    if (authUserError || !authUserData.user) {
      return jsonResponse(500, {
        error: `Could not load the login account: ${authUserError?.message || 'The Auth user was not found.'}`
      });
    }

    const profileValues = {
      full_name: fullName,
      email: targetEmail,
      role: updatedRole,
      department: updatedRole === 'user' ? department : null,
      phone_number: phoneNumber
    };
    const { error: profileUpdateError } = await serviceClient
      .from('profiles')
      .update(profileValues)
      .eq('id', authUserId);
    if (profileUpdateError) {
      return jsonResponse(500, { error: `Could not update the account profile: ${profileUpdateError.message}` });
    }

    if (managedAccount) {
      const { data: updatedManagedAccount, error: managedUpdateError } = await serviceClient
        .from('managed_accounts')
        .update({ username: updatedUsername, role: updatedRole })
        .eq('id', managedAccount.id)
        .select('id')
        .maybeSingle();
      if (managedUpdateError || !updatedManagedAccount) {
        const { error: rollbackError } = await serviceClient
          .from('profiles')
          .update({
            full_name: profile.full_name,
            email: profile.email,
            role: profile.role,
            department: profile.department,
            phone_number: profile.phone_number
          })
          .eq('id', authUserId);
        const rollbackDetail = rollbackError ? ` Profile rollback also failed: ${rollbackError.message}` : '';
        return jsonResponse(500, {
          error: `Could not update the managed account: ${managedUpdateError?.message || 'The account record was not found.'}.${rollbackDetail}`
        });
      }
    }

    const authUpdate: {
      email: string;
      email_confirm: boolean;
      user_metadata: Record<string, unknown>;
      password?: string;
    } = {
      email: targetEmail,
      email_confirm: true,
      user_metadata: {
        ...authUserData.user.user_metadata,
        username: updatedUsername,
        full_name: fullName
      }
    };
    if (password) authUpdate.password = password;

    const { error: authUpdateError } = await serviceClient.auth.admin.updateUserById(authUserId, authUpdate);
    if (authUpdateError) {
      const rollbackErrors: string[] = [];
      const { error: profileRollbackError } = await serviceClient
        .from('profiles')
        .update({
          full_name: profile.full_name,
          email: profile.email,
          role: profile.role,
          department: profile.department,
          phone_number: profile.phone_number
        })
        .eq('id', authUserId);
      if (profileRollbackError) rollbackErrors.push(`profile rollback failed: ${profileRollbackError.message}`);

      if (managedAccount) {
        const { error: managedRollbackError } = await serviceClient
          .from('managed_accounts')
          .update({ username: managedAccount.username, role: managedAccount.role })
          .eq('id', managedAccount.id);
        if (managedRollbackError) rollbackErrors.push(`account rollback failed: ${managedRollbackError.message}`);
      }

      const rollbackDetail = rollbackErrors.length ? ` ${rollbackErrors.join('; ')}.` : ' Account changes were reverted.';
      return jsonResponse(400, {
        error: `Could not update the login account: ${authUpdateError.message}.${rollbackDetail}`
      });
    }

    return jsonResponse(200, {
      account: {
        id: managedAccount?.id || profile.id,
        auth_user_id: authUserId,
        username: updatedUsername,
        login_identifier: managedAccount || targetEmail.toLowerCase().endsWith(`@${internalAuthDomain}`)
          ? updatedUsername
          : targetEmail,
        email: targetEmail,
        full_name: fullName,
        role: updatedRole,
        department: updatedRole === 'user' ? department : null,
        phone_number: phoneNumber,
        status: 'Active',
        can_manage: Boolean(managedAccount)
      }
    });
  }
  if (action !== 'create') return jsonResponse(400, { error: 'Choose a valid account action.' });

  const username = getText(payload.username).toLowerCase();
  const password = typeof payload.password === 'string' ? payload.password : '';
  const requestedRole = getText(payload.role);
  const role = accountRoles.find((accountRole) => accountRole === requestedRole) as AccountRole | undefined;
  const registrationRequestId = getText(payload.registrationRequestId);
  let registrationRequest: {
    id: string;
    employee_id: string;
    full_name: string;
    requested_role: string;
    phone_number: string;
    department: string | null;
  } | null = null;
  if (registrationRequestId) {
    const { data: requestRecord, error: requestError } = await serviceClient
      .from('account_registration_requests')
      .select('id, employee_id, full_name, requested_role, phone_number, department, status')
      .eq('id', registrationRequestId)
      .maybeSingle();
    if (requestError) {
      return jsonResponse(500, { error: `Could not load the approved registration: ${requestError.message}` });
    }
    if (!requestRecord || requestRecord.status !== 'approved') {
      return jsonResponse(409, { error: 'Only an approved ID registration can be used to create an account.' });
    }
    if (requestedRole !== requestRecord.requested_role) {
      return jsonResponse(400, { error: 'The account role must match the approved registration.' });
    }
    registrationRequest = requestRecord;
  }
  const phoneNumber = role && role !== 'admin'
    ? registrationRequest?.phone_number || getText(payload.phoneNumber)
    : '';
  const requestedDepartment = registrationRequest?.department || getText(payload.department);
  const departmentManual = payload.departmentManual === true;
  const fullName = registrationRequest?.full_name || getText(payload.fullName) || username;
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return jsonResponse(400, { error: 'Use 3 to 32 letters, numbers, dots, underscores, or hyphens for the account name.' });
  }
  if (!isValidPassword(password)) {
    return jsonResponse(400, { error: passwordPolicyError });
  }
  if (!role) return jsonResponse(400, { error: 'Choose a valid account role.' });
  if (role !== 'admin') {
    const digitCount = phoneNumber.replace(/\D/g, '').length;
    if (phoneNumber.length > 32) {
      return jsonResponse(400, { error: 'Phone numbers must be 32 characters or fewer.' });
    }
    if (!/^\+?[0-9][0-9(). -]*$/.test(phoneNumber) || digitCount < 7 || digitCount > 15) {
      return jsonResponse(400, { error: 'Enter a valid phone number with 7 to 15 digits.' });
    }
  }
  if (role === 'user' && !isAllowedDepartment(requestedDepartment)) {
    return jsonResponse(400, { error: 'Choose a listed department or enter a valid custom department in uppercase.' });
  }
  if (role !== 'user' && requestedDepartment) {
    return jsonResponse(400, { error: 'Departments can only be assigned to User accounts.' });
  }
  if (role === 'user' && departmentManual && !registrationRequest) {
    if (!isCustomDepartment(requestedDepartment)) {
      return jsonResponse(400, { error: 'Enter a valid custom department name in uppercase.' });
    }
    if (accountDepartments.some((department) => department.toUpperCase() === requestedDepartment.toUpperCase())) {
      return jsonResponse(409, { error: 'That department already exists. Select it from the department list instead.' });
    }

    const { data: existingDepartments, error: existingDepartmentsError } = await serviceClient
      .from('profiles')
      .select('id')
      .ilike('department', requestedDepartment)
      .limit(1);
    if (existingDepartmentsError) {
      return jsonResponse(500, { error: `Could not check the department name: ${existingDepartmentsError.message}` });
    }
    if (existingDepartments?.length) {
      return jsonResponse(409, { error: 'That department already exists. Select it from the department list instead.' });
    }
  }

  const internalEmail = `${username}@${internalAuthDomain}`;
  const { data: authData, error: authCreateError } = await serviceClient.auth.admin.createUser({
    email: internalEmail,
    password,
    email_confirm: true,
    user_metadata: { username, full_name: fullName }
  });
  if (authCreateError || !authData.user) {
    return jsonResponse(400, {
      error: 'Could not create the account. The name may already be in use or the password may not meet the Auth policy.'
    });
  }

  const cleanupAuthUser = async () => {
    const { error } = await serviceClient.auth.admin.deleteUser(authData.user.id);
    return error;
  };

  const { data: profile, error: profileError } = await serviceClient
    .from('profiles')
    .update({
      full_name: fullName,
      role,
      department: role === 'user' ? requestedDepartment : null,
      phone_number: phoneNumber || null,
      employee_id: registrationRequest?.employee_id || null
    })
    .eq('id', authData.user.id)
    .select('id')
    .maybeSingle();
  if (profileError || !profile) {
    const cleanupError = await cleanupAuthUser();
    const detail = profileError?.message || 'The profile record was not created.';
    return jsonResponse(500, {
      error: cleanupError
        ? `Could not assign the account role (${detail}); cleanup also failed (${cleanupError.message}).`
        : `Could not assign the account role: ${detail}`
    });
  }

  const { data: account, error: insertError } = await serviceClient
    .from('managed_accounts')
    .insert({ username, auth_user_id: authData.user.id, role, created_by: user.id })
    .select('id, username, role, created_at, auth_user_id')
    .single();
  if (insertError) {
    const cleanupError = await cleanupAuthUser();
    const detail = insertError.code === '23505'
      ? 'That account name is already in use.'
      : `Could not save the account record: ${insertError.message}`;
    return jsonResponse(insertError.code === '23505' ? 409 : 500, {
      error: cleanupError ? `${detail} Auth cleanup failed: ${cleanupError.message}` : detail
    });
  }

  if (registrationRequest) {
    const { data: completedRequest, error: requestCompleteError } = await serviceClient
      .from('account_registration_requests')
      .update({
        status: 'account_created',
        created_account_id: account.id
      })
      .eq('id', registrationRequest.id)
      .eq('status', 'approved')
      .select('id')
      .maybeSingle();
    if (requestCompleteError || !completedRequest) {
      const cleanupError = await cleanupAuthUser();
      return jsonResponse(500, {
        error: cleanupError
          ? `The account was created, but the ID request could not be completed (${requestCompleteError?.message || 'it was already used'}); cleanup also failed (${cleanupError.message}).`
          : `The ID request could not be completed, so the new account was removed: ${requestCompleteError?.message || 'the request was already used'}`
      });
    }
  }

  return jsonResponse(200, {
    account: {
      id: account.id,
      auth_user_id: account.auth_user_id,
      username: account.username,
      role: account.role,
      login_identifier: username,
      email: internalEmail,
      department: role === 'user' ? requestedDepartment : null,
      phone_number: phoneNumber || null,
      employee_id: registrationRequest?.employee_id || null,
      created_at: account.created_at,
      status: 'Active',
      registration_request_id: registrationRequest?.id || null
    }
  });
});
