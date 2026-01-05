var theirVideo = document.querySelector('#theirVideo');
//var btnCall = document.querySelector('#btnCall');
//var txtPeerUUid = document.querySelector('#txtPeerUUid');

var studentUUId;
var connectedUser, myConnection;
var streamGlobal;
var checkingTimeoutGlobal;
var closeConnectionGlobal = false;

// // Initialize Firebase
// var config = {
//     apiKey: "AIzaSyAgX7Blf1qVW50b1zjo3NcniFJq_yLd8zU",
//     authDomain: "rtcpeerconnection.firebaseapp.com",
//     databaseURL: "https://rtcpeerconnection.firebaseio.com",
//     projectId: "rtcpeerconnection",
//     storageBucket: "rtcpeerconnection.appspot.com",
//     messagingSenderId: "152689079419"
// };
// firebase.initializeApp(config);

var uuid; //Firebase guid for proctor
var peerUuids = [];
var peerIceCandidates = [];
var myIceCandidates = [];
// Get a reference to the database service
var database = firebase.database();


var r = firebase.database().ref('proctors/ids');
var id = r.push({ 'name': 'Proct Name' });
uuid = id.key;
console.log('Proctor Uuid: ' + uuid);
var reference = firebase.database().ref('webrtc/proctors/' + uuid);
reference.set({
    'uuid': uuid,
    'myOffer': false,
    'peerOffer': false,
    'myAnswer': false,
    'peerAnswer': false,
    'myIceCandidate': false,
    'peerIceCandidate': false,
    'isOnline': false,
    'isRenegotiationRequestedFromStudent': false,

    // 'proctorOffer': false,
    // 'studentAnswer': false,
    // 'proctorIceCandidatesArray': false,
    // 'studentIceCandidatesArray': false
});

var connectedRef = firebase.database().ref('.info/connected');
connectedRef.on('value', function (snap) {
    if (snap.val() === true) {
        console.log('connected');
        // some time later when we change our minds
        //onDisconnectRef.cancel();
        reference.update({ 'isOnline': true });
        reference.onDisconnect().update({ 'isOnline': false });
    }
    else {
        console.log('not connected');
    }
});


// var configuration = {
//     // "iceServers": [{ "url": "stun:stun.l.google.com:19302" }]
//     "iceServers": [{ "url": "stun:stun4.l.google.com:19302" }]
// };
var AssessmentConfig;
$.ajax(
    {
        url: 'assessment-config.json',
        type: "GET",
        dataType: "json",
        async: false,
        success: function (configAssessment) {
            AssessmentConfig = configAssessment;
        }
    });

var configuration = {
    "iceServers": [{ "credential": null, "username": null, "url": "stun:global.stun.twilio.com:3478?transport=udp" }]
}
$.ajax(
    {
        url: AssessmentConfig.GetIceServers,
        type: "POST",
        // data: {
        //     StudentWebGuid: studentWebGuid
        // },
        success: function (IceServerObj) {
            console.log('IceServers:' + IceServerObj);
            configuration = {
                "iceServers": IceServerObj
            }
        },
        error: function (data) {
            console.log('Oops, something went wrong in establishing Ice Servers.');
        }
    });
var constraints = {
    mandatory: {
        OfferToReceiveAudio: true,
        OfferToReceiveVideo: true,
        IceRestart: true
    }
}

var PeerConnection = window.RTCPeerConnection || window.mozRTCPeerConnection || window.webkitRTCPeerConnection;
var SessionDescription = window.RTCSessionDescription || window.mozRTCSessionDescription || window.webkitRTCSessionDescription;

navigator.getWebcam = (navigator.getUserMedia ||
    navigator.webkitGetUserMedia ||
    navigator.mozGetUserMedia ||
    navigator.msGetUserMedia);

function GetDesktopStream(isDesktopStreamRequested) {
    firebase.database().ref('webrtc/students/' + studentUUId).update({
        'isDesktopStreamRequested': isDesktopStreamRequested
    });
}
// navigator.getUserMedia({ video: { width: 352, height: 240 }, audio: true }, (localMediaStream) => {
//     createPeerConnections(localMediaStream);
// }
//     , e => {
//         console.log('Error', e);
//     });
function closeWebRTCPeerConnection() {
    closeConnectionGlobal = true;
    myConnection.close();
    if (streamGlobal) {
        streamGlobal.getTracks().forEach(track => track.stop())
    }

    var d = new Date,
        dformat = [d.getMonth() + 1,
        d.getDate(),
        d.getFullYear()].join('/') + ' ' +
            [d.getHours(),
            d.getMinutes(),
            d.getSeconds()].join(':');


    firebase.database().ref('webrtc/students/' + studentUUId).update({
        'proctoringEnded': dformat
    });
    reference.update({ 'proctorOffer': null });
    reference.update({ 'proctorIceCandidatesArray': null });
    reference.update({ 'studentAnswer': null });
    reference.update({ 'studentIceCandidatesArray': null });
    console.log('Set proctoringEnded on student');
}


function createPeerConnections(stream) {
    streamGlobal = stream;
    //creating our RTCPeerConnection object 	
    myConnection = new PeerConnection(configuration);
    if (stream === null) {
        //For 1 way proctor only:
        myConnection.addTransceiver("audio", { direction: "recvonly" });
        myConnection.addTransceiver("video", { direction: "recvonly" });
    }
    console.log("RTCPeerConnection object was created");
    console.log('RTCPeerConnection ' + myConnection);
    myConnection.oniceconnectionstatechange = function (event) {
        console.log('In oniceconnectionstatechange event state: ' + myConnection.iceConnectionState);
        if (myConnection.iceConnectionState == "failed" || myConnection.iceConnectionState == "disconnected" || myConnection.iceConnectionState == "closed") {
            if (myConnection.iceConnectionState == "closed" && closeConnectionGlobal == true) {
                closeConnectionGlobal = false;
                return;
            }
            console.log('myConnection has ' + myConnection.iceConnectionState + ' !');
            if (myConnection.iceConnectionState !== "closed") {
                console.log('Closing myConnection');
                myConnection.close();
            }
            myConnection.close();
            console.log('Restarting myConnection');
            createPeerConnections(streamGlobal);
            ConnectToStudent();
            if (checkingTimeoutGlobal) {
                clearTimeout(checkingTimeoutGlobal);
                checkingTimeoutGlobal = undefined;
            }
        }
        else if (myConnection.iceConnectionState == "checking") { //Start timeout
            //checkingTimeoutGlobal = setTimeout(function () {
            checkingTimeoutGlobal = setInterval(function () {
                clearTimeout(checkingTimeoutGlobal);
                checkingTimeoutGlobal = undefined;
                console.log('Reinitiating connection from - myConnection.iceConnectionState == "checking"');
                myConnection.close();
                console.log('Restarting myConnection');
                createPeerConnections(streamGlobal);
                ConnectToStudent();
                // }, 3000);
            }, 10000);
        }
        else {
            if (checkingTimeoutGlobal) {
                clearTimeout(checkingTimeoutGlobal);
                checkingTimeoutGlobal = undefined;
            }
        }
    }

    //setup ice handling
    //when the browser finds an ice candidate we send it to another peer 
    myConnection.onicecandidate = function (event) {
        console.log('event.candidate ' + JSON.stringify(event.candidate));
        // reference.update({
        //     'myIceCandidate': myIceCandidates
        // });

        // var tempMyIceCandidates = JSON.parse(JSON.stringify(myIceCandidates));
        // //Find peers to connect with to give the ice candidate to
        // console.log('Adding peerIceCandidate to: ' + 'webrtc/students/' + studentUUId);
        // firebase.database().ref('webrtc/students/' + studentUUId).update({
        //     'peerIceCandidate': tempMyIceCandidates
        // });
        // if (peerUuids.indexOf(studentUUId) == -1) {
        //     peerUuids.push(studentUUId);
        // }
        if (event.candidate == null) {
            reference.update({
                'proctorIceCandidatesArray': myIceCandidates
            });
            myIceCandidates = [] //Reset the array so that new candidates can be added in case of network change
        }
        else { //Fill all candidates in an array
            myIceCandidates.push(event.candidate);
        }

    };

    myConnection.onnegotiationneeded = function () {
        console.log('RE-NEGOTIATION NEEDED!');
    }
    //Handle streams on each peer
    if (streamGlobal !== null) {
        myConnection.addStream(streamGlobal);
    }
    console.log("Added local stream to myPeerConnection");
    myConnection.onaddstream = gotRemoteStream;
};

//Success! Show the remote video...
function gotRemoteStream(event) { //Success! Show the remote video...
    let streamOld = theirVideo.srcObject;
    console.log('Old Stream ' + streamOld);
    if (streamOld) {
        theirVideo.onpause = function () {
            console.log('In video paused');
            let tracks = streamOld.getTracks();

            tracks.forEach(function (track) {
                track.stop();
            });
            console.log('Stopped old stream tracks');
            //theirVideo.srcObject = null;

            theirVideo.srcObject = event.stream;
            theirVideo.play();
            console.log("Got remote stream!");
        };
        theirVideo.pause();
    }
    else {
        theirVideo.srcObject = event.stream;
        theirVideo.play();
        console.log("Got remote stream!");
    }
}

//when we got ice candidate from another user 
reference.child('studentIceCandidatesArray').on('value', function (snapshot) {
    if (snapshot.val() == null) {
        console.log('peerIceCandidate snapshot.val() is null');
        return;
    }
    if (snapshot.val() !== false) {
        var iceCandidate = snapshot.val();
        console.log('Ice Candidate recd from student: ' + snapshot.val());
        myConnection.addIceCandidate(new RTCIceCandidate(iceCandidate));

        // // if (!myConnection || !myConnection.remoteDescription || !myConnection.remoteDescription.type) {
        // //     //push candidate onto queue...
        // //     //peerIceCandidates.push(iceCandidate);
        // //     peerIceCandidates = iceCandidate;
        // //     console.log('Added to Array (remoteDescription not set): ' + JSON.stringify(iceCandidate));
        // // }
        // // else {
        // try {
        //     peerIceCandidates = iceCandidate;
        //     console.log('Added to Array: ' + JSON.stringify(iceCandidate));
        //     peerIceCandidates.forEach(function (iceCandidateArrItem) {
        //         myConnection.addIceCandidate(new RTCIceCandidate(iceCandidateArrItem));
        //         console.log('Made Candidate: ' + JSON.stringify(iceCandidateArrItem));
        //     });
        //     peerIceCandidates = [];
        // }
        // catch (e) {
        //     console.log('Add Ice Candidate error: ' + e);
        // }
        // //}
    }
});

//When re-negotiation is requested from student on account of removeStream / addStream:
reference.child('isRenegotiationRequestedFromStudent').on('value', function (snapshot) {
    if (snapshot.val() == null) {
        console.log('isRenegotiationRequestedFromStudent snapshot.val() is null');
        return;
    }
    if (snapshot.val() === true) {
        reference.child('isRenegotiationRequestedFromStudent').update({
            'isRenegotiationRequestedFromStudent': false
        });
        console.log('Initiating re-negotiation as requested from student');
        ConnectToStudent();
    }
});

//make an offer 
//btnCall.addEventListener("click", function () {
function ConnectStudentWebrtc(studentKey, isProctorScreenToBeCaptured) {
    studentUUId = studentKey;
    if (isProctorScreenToBeCaptured) {
        navigator.getUserMedia({ video: { width: 200, height: 140 }, audio: true }, (localMediaStream) => {
            createPeerConnections(localMediaStream);
            ConnectToStudent();
        }
            , e => {
                console.log('Error', e);
            });
    }
    else {
        createPeerConnections(null);
        ConnectToStudent();
    }
};

function ConnectToStudent() {
    myConnection.createOffer(function (offer) {
        firebase.database().ref('webrtc/students/' + studentUUId).update({
            'proctorId': null
        })
            .then(() => {
                // Data saved successfully!
                reference.update({
                    'proctorOffer': offer
                });
                console.log('Added peerOffer');
                firebase.database().ref('webrtc/students/' + studentUUId).update({
                    'proctorId': uuid
                });
                console.log('Added proctorId to student record')
                // if (peerUuids.indexOf(studentUUId) == -1) {
                //     peerUuids.push(studentUUId);
                // }
                console.log('offer ' + JSON.stringify(offer));
                myConnection.setLocalDescription(offer);
            })

    }, function (error) {
        console.log("An error has occurred.");
    }, constraints);
}


//When an answer is received in response to offer:
reference.child('studentAnswer').on('value', function (snapshot) {
    if (snapshot.val() == null) {
        console.log('studentAnswer snapshot.val() is null');
        return;
    }
    if (snapshot.val() !== false) {
        console.log('Answer received!');
        var peerAnswer = snapshot.val();
        myConnection.setRemoteDescription(new RTCSessionDescription(peerAnswer), function () {
            // peerIceCandidates.forEach(function (iceCandidateArrItem) {
            //     myConnection.addIceCandidate(new RTCIceCandidate(iceCandidateArrItem));
            //     console.log('Made Candidate on peerAnswer received: ' + JSON.stringify(iceCandidateArrItem));
            // });
            // peerIceCandidates = [];
        });
    }
});

function PostProctorMessageToStudent(uuid, msg) {
    var d = new Date,
        dformat = [d.getMonth() + 1,
        d.getDate(),
        d.getFullYear()].join('/') + ' ' +
            [d.getHours(),
            d.getMinutes(),
            d.getSeconds()].join(':');

    firebase.database().ref('webrtc/students/' + uuid).update({
        'proctorMsg': msg + ' - at ' + dformat
    });
}

function PauseExam(uuid) {
    var d = new Date,
        dformat = [d.getMonth() + 1,
        d.getDate(),
        d.getFullYear()].join('/') + ' ' +
            [d.getHours(),
            d.getMinutes(),
            d.getSeconds()].join(':');

    firebase.database().ref('webrtc/students/' + uuid).update({
        'pauseExam': dformat
    });
}

function ResumeExam(uuid) {
    var d = new Date,
        dformat = [d.getMonth() + 1,
        d.getDate(),
        d.getFullYear()].join('/') + ' ' +
            [d.getHours(),
            d.getMinutes(),
            d.getSeconds()].join(':');

    firebase.database().ref('webrtc/students/' + uuid).update({
        'resumeExam': dformat
    });
}