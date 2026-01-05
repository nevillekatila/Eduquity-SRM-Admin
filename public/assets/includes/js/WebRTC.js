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
    "iceServers": [{ "credential": null, "username": null, "url": "stun:global.stun.twilio.com:3478?transport=udp", "urls": "stun:global.stun.twilio.com:3478?transport=udp" }]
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

            configuration.iceServers.forEach(function (item) { console.log(item.url); item.urls = item.url })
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

    firebase.database().ref('webrtc/students/' + studentUUId).off();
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
            // checkingTimeoutGlobal = setInterval(function () {
            //     clearTimeout(checkingTimeoutGlobal);
            //     checkingTimeoutGlobal = undefined;
            //     console.log('Reinitiating connection from - myConnection.iceConnectionState == "checking"');
            //     myConnection.close();
            //     console.log('Restarting myConnection');
            //     createPeerConnections(streamGlobal);
            //     ConnectToStudent();
            //     // }, 3000);
            // }, 10000);
        }
        else {
            if (checkingTimeoutGlobal) {
                clearTimeout(checkingTimeoutGlobal);
                checkingTimeoutGlobal = undefined;
            }
        }
        if (myConnection.iceConnectionState == "connected") {
            setTimeout(function(){
                $('#RemoteProctoringVideoLoaderDiv').css('display', 'none');
                $('#theirVideo').css('display', 'inline-block');
            }, 500)
            
        }
    }

    //setup ice handling
    //when the browser finds an ice candidate we send it to another peer 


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


function ManuallyAllocateProctorToPlayer(studentKey, ProctorUsername) {
    firebase.database().ref('webrtc/students/' + studentKey).update({
        'UniversityCode': ProctorUsername
    });
}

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
                alert("Unable to access the proctor's camera or microphone. Please ensure that your camera / mic is not being used in another application / browser. Error Details: " + e.message)
            });
    }
    else {
        createPeerConnections(null);
        ConnectToStudent();
    }
};

function ConnectToStudent() {
    firebase.database().ref('webrtc/students/' + studentUUId).update({
        'proctorId': null
    }).then(() => {
        firebase.database().ref('webrtc/students/' + studentUUId).update({
            'proctorId': uuid
        })
            .then(() => {

                firebase.database().ref('webrtc/students/' + studentUUId).child('isStudentReadyForOffer').on('value', async function (snapshot) {
                    if (snapshot.val() != null && snapshot.val() != false) {
                        firebase.database().ref('webrtc/students/' + studentUUId).update({ 'isStudentReadyForOffer': false });
                        firebase.database().ref('webrtc/students/' + studentUUId).child('isStudentReadyForOffer').off();

                        myConnection.onicecandidate = function (event) {
                            console.log('event.candidate ' + JSON.stringify(event.candidate));

                            reference.update({
                                'proctorIceCandidatesArray': event.candidate
                            });

                        };

                        // myConnection.createOffer(function (offer) {
                        //     myConnection.setLocalDescription(offer);

                        // })


                        myConnection
                            .createOffer()
                            .then(async (offer) => {
                                await myConnection.setLocalDescription(offer);
                                reference.update({
                                    'proctorOffer': offer
                                });
                                console.log('Added peerOffer');

                                console.log('Added proctorId to student record')
                                // if (peerUuids.indexOf(studentUUId) == -1) {
                                //     peerUuids.push(studentUUId);
                                // }
                                console.log('offer ' + JSON.stringify(offer));
                            })
                            .catch((reason) => {
                                console.log('Error in creating offer')
                            });
                    }
                });

            }, function (error) {
                console.log("An error has occurred.");
            }, constraints);
        //}

        //})
    });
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
        //myConnection.setRemoteDescription(new RTCSessionDescription(peerAnswer), function () {

        myConnection.setRemoteDescription(peerAnswer).then(function () {

            //when we got ice candidate from another user 
            reference.child('studentIceCandidatesArray').on('value', function (snapshot) {
                // if (snapshot.val() == null) {
                //     console.log('peerIceCandidate snapshot.val() is null');
                //     return;
                // }
                if (snapshot.val() !== false) {
                    var iceCandidate = snapshot.val();
                    console.log('Ice Candidate recd from student: ' + snapshot.val());
                    // myConnection.addIceCandidate(new RTCIceCandidate(iceCandidate));
                    myConnection.addIceCandidate(iceCandidate);

                    // // if (!myConnection || !myConnection.remoteDescription || !myConnection.remoteDescription.type) {
                    // //     //push candidate onto queue...
                    // //     //peerIceCandidates.push(iceCandidate);
                    // //     peerIceCandidates = iceCandidate;
                    // //     console.log('Added to Array (remoteDescriptiorln not set): ' + JSON.stringify(iceCandidate));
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

function ForceShutSoftware(uuid) {
    var d = new Date,
        dformat = [d.getMonth() + 1,
        d.getDate(),
        d.getFullYear()].join('/') + ' ' +
            [d.getHours(),
            d.getMinutes(),
            d.getSeconds()].join(':');

    firebase.database().ref('webrtc/students/' + uuid).update({
        'forceShutSoftware': dformat
    });
}