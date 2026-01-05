var theirVideo = document.querySelector('#theirVideo');
//var btnCall = document.querySelector('#btnCall');
//var txtPeerUUid = document.querySelector('#txtPeerUUid');

var studentUUId;
var connectedUser, myConnection;
var streamGlobal;
var checkingTimeoutGlobal;
var closeConnectionGlobal = false;


var uuid; //Firebase guid for proctor
var peerUuids = [];
var peerIceCandidates = [];
var myIceCandidates = [];

var chat = null;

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
    // firebase.database().ref('webrtc/students/' + studentUUId).update({
    //     'isDesktopStreamRequested': isDesktopStreamRequested
    // });
    chat.server.requestStreamChangeFromStudent(studentUUId, isDesktopStreamRequested);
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
    // myConnection.onicecandidate = function (event) {
    //     console.log('event.candidate ' + JSON.stringify(event.candidate));
    //     chat.server.sendIceCandidatesToStudent(studentUUId, JSON.stringify(event.candidate));
    // };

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
// reference.child('peerIceCandidate').on('value', function (snapshot) {
//     if (snapshot.val() == null) {
//         console.log('peerIceCandidate snapshot.val() is null');
//         return;
//     }
//     if (snapshot.val() !== false) {
//         console.log('Ice Candidate recd from peer!');
//         var iceCandidate = snapshot.val();
//         if (!myConnection || !myConnection.remoteDescription || !myConnection.remoteDescription.type) {
//             //push candidate onto queue...
//             //peerIceCandidates.push(iceCandidate);
//             peerIceCandidates = iceCandidate;
//             console.log('Added to Array (remoteDescription not set): ' + JSON.stringify(iceCandidate));
//         }
//         else {
//             try {
//                 peerIceCandidates = iceCandidate;
//                 console.log('Added to Array: ' + JSON.stringify(iceCandidate));
//                 peerIceCandidates.forEach(function (iceCandidateArrItem) {
//                     myConnection.addIceCandidate(new RTCIceCandidate(iceCandidateArrItem));
//                     console.log('Made Candidate: ' + JSON.stringify(iceCandidateArrItem));
//                 });
//                 peerIceCandidates = [];
//             }
//             catch (e) {
//                 console.log('Add Ice Candidate error: ' + e);
//             }
//         }
//     }
// });

//When re-negotiation is requested from student on account of removeStream / addStream:
// reference.child('isRenegotiationRequestedFromStudent').on('value', function (snapshot) {
//     if (snapshot.val() == null) {
//         console.log('isRenegotiationRequestedFromStudent snapshot.val() is null');
//         return;
//     }
//     if (snapshot.val() === true) {
//         reference.child('isRenegotiationRequestedFromStudent').update({
//             'isRenegotiationRequestedFromStudent': false
//         });
//         console.log('Initiating re-negotiation as requested from student');
//         ConnectToStudent();
//     }
// });

//make an offer 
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
        $(function () {
            // Declare a proxy to reference the hub.
            $.connection.hub.url = 'https://remoteproctoctor.azurewebsites.net/signalr';
            chat = $.connection.chatHub;

            chat.client.peerAnswerReceivedFromStudent = function (answer) {
                console.log('Peer Answer Recd: ' + answer);
                var peerAnswer = JSON.parse(answer);
                myConnection.setRemoteDescription(new RTCSessionDescription(peerAnswer), function () {
                    peerIceCandidates.forEach(function (iceCandidateArrItem) {
                        myConnection.addIceCandidate(new RTCIceCandidate(iceCandidateArrItem));
                        console.log('Made Candidate on peerAnswer received: ' + JSON.stringify(iceCandidateArrItem));
                    });
                    peerIceCandidates = [];
                });
            };
            chat.client.getIceCandidateFromStudent = function (IceCandidate) {
                console.log('Got Ice Candidate from SignalR: ' + IceCandidate);
                myConnection.addIceCandidate(new RTCIceCandidate(JSON.parse(IceCandidate)));
            };

            $.connection.hub.start().done(function () {
                let d = new Date();
                console.log(`Started on: ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`);
                chat.server.updateProctorPeerOffer(studentUUId, JSON.stringify(offer));

                //setup ice handling
                //when the browser finds an ice candidate we send it to another peer 
                myConnection.onicecandidate = function (event) {
                    console.log('event.candidate ' + JSON.stringify(event.candidate));
                    chat.server.sendIceCandidatesToStudent(studentUUId, JSON.stringify(event.candidate));
                };
            });
            $.connection.hub.disconnected(function () {
                console.log('SignalR disconnected');
                let d = new Date();
                console.log(`Disconnected on: ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`);
                if ($.connection.hub.lastError) { console.log("Disconnected. Reason: " + $.connection.hub.lastError.message); }

            });
            $.connection.hub.reconnecting(function () {
                console.log('SignalR reconnecting....');
            });
            $.connection.hub.reconnected(function () {
                console.log('SignalR reconnected');
            });

            $.connection.hub.disconnected(function () {
                console.log('SignalR disconnected');
                let d = new Date();
                console.log(`Disconnected on: ${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}`);
                if ($.connection.hub.lastError) { console.log("Disconnected. Reason: " + $.connection.hub.lastError.message); }

                console.log('Attempting to reconnect after connection.hub.disconnected....');
                var ReconnectIntervalAfterDisconnect = setInterval(function () {
                    $.connection.hub.start().done(function () {
                        clearInterval(ReconnectIntervalAfterDisconnect);
                    });
                }, 5000)

            });
        });


        myConnection.setLocalDescription(offer);
    }, function (error) {
        console.log("An error has occurred.");
    }, constraints);
}


function PostProctorMessageToStudent(uuid, msg) {
    // var d = new Date,
    //     dformat = [d.getMonth() + 1,
    //     d.getDate(),
    //     d.getFullYear()].join('/') + ' ' +
    //         [d.getHours(),
    //         d.getMinutes(),
    //         d.getSeconds()].join(':');

    // firebase.database().ref('webrtc/students/' + uuid).update({
    //     'proctorMsg': msg + ' - at ' + dformat
    // });
    chat.server.postProctorMessageToStudent(studentUUId, msg);
}

function PauseExam(uuid) {
    // var d = new Date,
    //     dformat = [d.getMonth() + 1,
    //     d.getDate(),
    //     d.getFullYear()].join('/') + ' ' +
    //         [d.getHours(),
    //         d.getMinutes(),
    //         d.getSeconds()].join(':');

    // firebase.database().ref('webrtc/students/' + uuid).update({
    //     'pauseExam': dformat
    // });
    chat.server.requestPauseExamFromStudent(studentUUId);
}

function ResumeExam(uuid) {
    // var d = new Date,
    //     dformat = [d.getMonth() + 1,
    //     d.getDate(),
    //     d.getFullYear()].join('/') + ' ' +
    //         [d.getHours(),
    //         d.getMinutes(),
    //         d.getSeconds()].join(':');

    // firebase.database().ref('webrtc/students/' + uuid).update({
    //     'resumeExam': dformat
    // });
    chat.server.requestResumeExamFromStudent(studentUUId);
}