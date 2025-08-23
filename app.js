// --- Firebase + App Logic (extracted from whole.html) ---
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, query, onSnapshot, updateDoc, deleteDoc, where, addDoc } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

// Global variables for Canvas environment and user files
const __app_id = "gym-management-64c4d"; // Hardcoded value from the user's firebase-config.js
import { firebaseConfig } from "./firebase-config.js";
const __initial_auth_token = null;

// Get elements from the DOM
const loadingScreen = document.getElementById('loading');
const loginPage = document.getElementById('loginPage');
const adminDashboard = document.getElementById('adminDashboard');
const memberDashboard = document.getElementById('memberDashboard');
const userDashboard = document.getElementById('userDashboard');
const loginForm = document.getElementById('loginForm');
const messageBox = document.getElementById('msg');
const modal = document.getElementById('customModal');
const modalTitle = document.getElementById('modal-title');
const modalMessage = document.getElementById('modal-message');
const modalCloseBtn = document.getElementById('modal-close');

let db;
let auth;
let userId;
let isAuthReady = false;

// --- Firebase Initialization and Auth Logic ---

// Function to display a custom modal message
function showMessage(msg, type) {
    modalTitle.textContent = type === 'error' ? 'Error' : 'Success';
    modalMessage.textContent = msg;
    modal.style.display = 'flex';
}
window.showMessage = showMessage; // expose for other inline handlers

// Close modal
modalCloseBtn.addEventListener('click', () => {
    modal.style.display = 'none';
});

async function initFirebaseAndAuth() {
    try {
        // Initialize Firebase
        const app = initializeApp(firebaseConfig);
        auth = getAuth(app);
        db = getFirestore(app);

        // Wait for auth state to be ready
        await new Promise(resolve => {
            onAuthStateChanged(auth, user => {
                console.log('Auth state changed', user);
                userId = user ? user.uid : null;
                isAuthReady = true;
                if (user) {
                    handleDashboardDisplay(user);
                } else {
                    // User is signed out, show login page
                    loginPage.style.display = 'flex';
                    loadingScreen.style.display = 'none';
                    adminDashboard.style.display = 'none';
                    memberDashboard.style.display = 'none';
                    userDashboard.style.display = 'none';
                }
                resolve();
            });
        });
    } catch (error) {
        console.error("Firebase Initialization Error:", error);
        showMessage(`Failed to initialize Firebase: ${error.message}`, 'error');
    }
}

// Handle login form submission
window.handleLogin = async () => {
    const email = loginForm.email.value;
    const password = loginForm.password.value;
    const role = loginForm.role.value;
    messageBox.textContent = '';
    messageBox.className = 'msg';
    const loginBtn = document.getElementById('loginBtn');
    loginBtn.textContent = 'Signing in...';

    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        const user = userCredential.user;

        // Check user's role from Firestore to confirm it matches the selected role
        const userDocRef = doc(db, 'users', user.uid);
        const userDocSnap = await getDoc(userDocRef);

        if (userDocSnap.exists()) {
            const userData = userDocSnap.data();
            if (userData.role === role) {
                messageBox.textContent = `Welcome, ${userData.role}!`;
                messageBox.className = 'msg success';
                handleDashboardDisplay(user, userData.role);
            } else {
                // Role mismatch, sign out the user
                await signOut(auth);
                showMessage(`Login failed: The role you selected does not match your account.`, 'error');
            }
        } else {
            // No user data in Firestore, sign out
            await signOut(auth);
            showMessage('User data not found in Firestore. Please contact the admin.', 'error');
        }
    } catch (error) {
        console.error('Login Error:', error);
        let errorMessage = 'An error occurred during login.';
        if (error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
            errorMessage = 'Invalid email or password.';
        } else {
            errorMessage = error.message;
        }
        showMessage(errorMessage, 'error');
    } finally {
        document.getElementById('loginBtn').textContent = 'Sign in';
    }
};
    

// Handle logout
window.handleLogout = async () => {
    try {
        await signOut(auth);
        // The onAuthStateChanged listener will handle the UI update
    } catch (error) {
        console.error('Logout Error:', error);
        showMessage(`Logout failed: ${error.message}`, 'error');
    }
};

// Display the correct dashboard based on the user's role
async function handleDashboardDisplay(user, role = null) {
    loginPage.style.display = 'none';
    loadingScreen.style.display = 'flex';
    adminDashboard.style.display = 'none';
    memberDashboard.style.display = 'none';
    userDashboard.style.display = 'none';

    try {
        if (!role) {
            const userDocRef = doc(db, 'users', user.uid);
            const userDocSnap = await getDoc(userDocRef);
            if (userDocSnap.exists()) {
                role = userDocSnap.data().role;
            } else {
                throw new Error('User role not found in Firestore.');
            }
        }

        document.getElementById(`${role}-user-id`).textContent = user.uid;
        
        // Show the correct dashboard and hide others
        if (role === 'admin') {
            adminDashboard.style.display = 'block';
            setupAdminDashboard();
        } else if (role === 'member') {
            memberDashboard.style.display = 'block';
            setupMemberDashboard();
        } else if (role === 'user') {
            userDashboard.style.display = 'block';
            setupUserDashboard();
        } else {
            throw new Error('Invalid user role.');
        }
        
        loadingScreen.style.display = 'none';
        lucide.createIcons(); // Re-render icons after content is visible
    } catch (error) {
        console.error('Dashboard Display Error:', error);
        showMessage(`Failed to load dashboard: ${error.message}`, 'error');
        await signOut(auth); // Sign out on error
    }
}

// --- Dashboard Specific Functions ---

// Admin Dashboard
async function setupAdminDashboard() {
    const membersCollectionRef = collection(db, 'members');
    const membersTableContainer = document.getElementById('members-table-container');
    const billMemberSelect = document.getElementById('bill-member-select');
    const notificationMemberSelect = document.getElementById('notification-member-select');

    // Listen for changes to the members collection
    onSnapshot(membersCollectionRef, (snapshot) => {
        if (snapshot.empty) {
            membersTableContainer.innerHTML = '<p class="text-gray-500 text-center p-4">No members found.</p>';
            billMemberSelect.innerHTML = '<option value="" disabled selected>No members available</option>';
            notificationMemberSelect.innerHTML = '<option value="" disabled selected>No members available</option>';
            return;
        }

        // Update members table
        let tableHtml = `
            <div class="table-container">
                <table class="min-w-full">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        // Populate the member select dropdowns and the table
        let billOptionsHtml = '<option value="" disabled selected>Select a member</option>';
        let notificationOptionsHtml = '<option value="" disabled selected>Select a member</option>';
        snapshot.forEach(docSnap => {
            const member = docSnap.data();
            tableHtml += `
                <tr>
                    <td>${member.name}</td>
                    <td>${member.email}</td>
                    <td>
                        <button onclick="updateMember('${docSnap.id}')" class="text-blue-600 hover:text-blue-800">Edit</button>
                        <button onclick="deleteMember('${docSnap.id}')" class="text-red-600 hover:text-red-800 ml-2">Delete</button>
                    </td>
                </tr>
            `;
            billOptionsHtml += `<option value="${docSnap.id}">${member.name} (${member.email})</option>`;
            notificationOptionsHtml += `<option value="${docSnap.id}">${member.name} (${member.email})</option>`;
        });
        tableHtml += `
                    </tbody>
                </table>
            </div>
        `;
        membersTableContainer.innerHTML = tableHtml;
        billMemberSelect.innerHTML = billOptionsHtml;
        notificationMemberSelect.innerHTML = notificationOptionsHtml;
    });
}

window.updateMember = (id) => {
    showMessage(`Update functionality for member ${id} is a placeholder.`, 'success');
};

window.deleteMember = async (id) => {
    const membersCollectionRef = collection(db, 'members');
    try {
        await deleteDoc(doc(membersCollectionRef, id));
        showMessage(`Member deleted successfully.`, 'success');
    } catch (error) {
        console.error("Error deleting member: ", error);
        showMessage(`Failed to delete member: ${error.message}`, 'error');
    }
};

document.getElementById('addMemberForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('new-member-email').value;
    const password = document.getElementById('new-member-password').value;
    const name = document.getElementById('new-member-name').value;
    
    // Note: Creating users via the client SDK is generally not recommended for security reasons.
    // This is a placeholder for a more robust admin-side user creation flow.
    try {
        // First, create the user in Firebase Authentication
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const uid = userCredential.user.uid;

        // Then, add the member details to the 'members' collection
        const membersCollectionRef = collection(db, 'members');
        await setDoc(doc(membersCollectionRef), {
            name: name,
            email: email,
            uid: uid, // Store uid in the member document for easy lookup
            createdAt: new Date()
        });
        
        // Finally, add the role to the 'users' collection to enable login
        const userDocRef = doc(db, 'users', uid);
        await setDoc(userDocRef, {
            email: email,
            role: 'member'
        });

        showMessage(`Successfully added member: ${name}`, 'success');
        document.getElementById('addMemberForm').reset();
    } catch (error) {
        console.error("Error adding member: ", error);
        showMessage(`Failed to add member: ${error.message}`, 'error');
    }
});

window.createBill = async () => {
    const memberId = document.getElementById('bill-member-select').value;
    const amount = document.getElementById('bill-amount').value;
    const dueDate = document.getElementById('bill-due-date').value;
    const description = document.getElementById('bill-description').value;
    
    if (!memberId || !amount || !dueDate || !description) {
        showMessage('Please fill out all fields to create a bill.', 'error');
        return;
    }
    
    const memberDocRef = doc(db, 'members', memberId);
    const memberDocSnap = await getDoc(memberDocRef);
    
    if (!memberDocSnap.exists()) {
        showMessage('Selected member not found. Please refresh and try again.', 'error');
        return;
    }

    const memberData = memberDocSnap.data();

    try {
        const billsCollectionRef = collection(db, 'bills');
        const newBill = {
            memberId: memberData.uid, // Use the member's UID
            memberName: memberData.name,
            memberEmail: memberData.email,
            amount: parseFloat(amount),
            dueDate: dueDate,
            description: description,
            status: 'Unpaid',
            createdAt: new Date().toISOString()
        };
        
        const billDocRef = await addDoc(billsCollectionRef, newBill);
        showMessage(`Bill for ${memberData.name} created successfully!`, 'success');
        
        displayBill(newBill);
        document.getElementById('createBillForm').reset();
    } catch (error) {
        console.error("Error creating bill: ", error);
        showMessage(`Failed to create bill: ${error.message}`, 'error');
    }
};

function displayBill(billData) {
    const billDisplayCard = document.getElementById('bill-display-card');
    const billOutput = document.getElementById('bill-output');
    
    const billHtml = `
        <div class="bill-header">
            <h1 class="text-3xl font-bold">FitPro Gym</h1>
            <p class="text-gray-500">Model Town, Ludhiana, 141013</p>
            <p class="text-gray-500">admin@gmail.com | +91 9568358945</p>
        </div>
        <hr class="my-4"/>
        <div class="bill-details text-sm text-gray-700">
            <div class="detail-item">
                <span>Bill To:</span>
                <span class="font-semibold">${billData.memberName}</span>
            </div>
            <div class="detail-item">
                <span>Email:</span>
                <span class="font-semibold">${billData.memberEmail}</span>
            </div>
            <div class="detail-item">
                <span>Bill Date:</span>
                <span class="font-semibold">${new Date().toLocaleDateString()}</span>
            </div>
            <div class="detail-item">
                <span>Due Date:</span>
                <span class="font-semibold">${new Date(billData.dueDate).toLocaleDateString()}</span>
            </div>
        </div>
        <hr class="my-4"/>
        <div class="bill-items text-sm text-gray-700">
            <h3 class="font-semibold text-lg mb-2">Invoice Items</h3>
            <div class="detail-item">
                <span>${billData.description}</span>
                <span class="font-semibold">₹${billData.amount.toFixed(2)}</span>
            </div>
        </div>
        <hr class="my-4"/>
        <div class="bill-total">
            <span>Total Amount Due:</span>
            <span>₹${billData.amount.toFixed(2)}</span>
        </div>
        <hr class="my-4"/>
        <div class="bill-footer text-gray-500 text-xs">
            <p>Thank you for being a part of our fitness community!</p>
            <p>Please make your payment on or before the due date.</p>
        </div>
        <button onclick="window.print()" class="bill-print-btn">Print Bill</button>
    `;
    billOutput.innerHTML = billHtml;
    billDisplayCard.style.display = 'block';
}

document.getElementById('sendNotificationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const memberDocId = document.getElementById('notification-member-select').value;
    const title = document.getElementById('notification-title').value;
    const message = document.getElementById('notification-message').value;

    if (!memberDocId || !title || !message) {
        showMessage('Please fill out all fields.', 'error');
        return;
    }
    
    try {
        // Get the member's UID from the members collection using the document ID
        const memberDocRef = doc(db, 'members', memberDocId);
        const memberDocSnap = await getDoc(memberDocRef);
        if (!memberDocSnap.exists()) {
            showMessage('Selected member not found.', 'error');
            return;
        }
        const memberData = memberDocSnap.data();
        const memberUid = memberData.uid;

        // Add the notification to the notifications collection
        const notificationsCollectionRef = collection(db, 'notifications');
        await addDoc(notificationsCollectionRef, {
            memberId: memberUid, // Use the member's Firebase Auth UID
            title: title,
            message: message,
            date: new Date().toLocaleDateString(),
            createdAt: new Date().toISOString()
        });

        showMessage(`Notification sent to ${memberData.name}!`, 'success');
        document.getElementById('sendNotificationForm').reset();
    } catch (error) {
        console.error('Error sending notification:', error);
        showMessage(`Failed to send notification: ${error.message}`, 'error');
    }
});


// Member Dashboard
async function setupMemberDashboard() {
    const billsCollectionRef = collection(db, 'bills');
    const notificationsCollectionRef = collection(db, 'notifications');
    const memberBillsContainer = document.getElementById('member-bills-table-container');
    const memberNotificationsContainer = document.getElementById('member-notifications-container');

    // Set up a real-time listener for the member's bills
    const billsQuery = query(billsCollectionRef, where("memberId", "==", userId));
    onSnapshot(billsQuery, (snapshot) => {
        if (snapshot.empty) {
            memberBillsContainer.innerHTML = '<p class="text-gray-500 text-center p-4">No bills found.</p>';
            return;
        }

        let tableHtml = `
            <div class="table-container">
                <table class="min-w-full">
                    <thead>
                        <tr>
                            <th>Bill ID</th>
                            <th>Amount</th>
                            <th>Due Date</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        snapshot.forEach(docSnap => {
            const bill = docSnap.data();
            const statusClass = bill.status === 'Paid' ? 'text-green-600' : 'text-red-600';
            tableHtml += `
                <tr>
                    <td>${docSnap.id}</td>
                    <td>₹${bill.amount}</td>
                    <td>${bill.dueDate}</td>
                    <td class="${statusClass}">${bill.status}</td>
                </tr>
            `;
        });
        tableHtml += `
                    </tbody>
                </table>
            </div>
        `;
        memberBillsContainer.innerHTML = tableHtml;
    });
    
    // Set up a real-time listener for the member's notifications
    const notificationsQuery = query(notificationsCollectionRef, where("memberId", "==", userId));
    onSnapshot(notificationsQuery, (snapshot) => {
        if (snapshot.empty) {
            memberNotificationsContainer.innerHTML = '<p class="text-gray-500 text-center">No notifications found.</p>';
            return;
        }

        let notificationsHtml = '';
        snapshot.forEach(docSnap => {
            const notification = docSnap.data();
            notificationsHtml += `
                <div class="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                    <h4 class="font-medium text-blue-800">${notification.title}</h4>
                    <p class="text-sm text-blue-700">${notification.message}</p>
                    <span class="text-xs text-gray-500">${notification.date}</span>
                </div>
            `;
        });
        memberNotificationsContainer.innerHTML = notificationsHtml;
    });
}

// User Dashboard
async function setupUserDashboard() {
    const userDetailEmail = document.getElementById('user-detail-email');
    const userDetailRole = document.getElementById('user-detail-role');

    const userDocRef = doc(db, 'users', userId);
    onSnapshot(userDocRef, (docSnap) => {
        if (docSnap.exists()) {
            const userData = docSnap.data();
            userDetailEmail.textContent = userData.email || 'N/A';
            userDetailRole.textContent = userData.role || 'N/A';
        } else {
            userDetailEmail.textContent = 'Not found';
            userDetailRole.textContent = 'Not found';
        }
    });
}

// Initialize the app on window load
window.addEventListener('load', initFirebaseAndAuth);
